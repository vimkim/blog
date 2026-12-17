---
title: "Running systemd Inside Docker: Pushing Past Container Conventions"
description: "Configuring Rocky Linux 8 with systemd as PID 1 inside Docker to enable core dumps, GDB analysis, strace, and direct NIC access."
slug: "running-systemd-in-docker"
lang: "en"
translationOf: "Docker-컨테이너에서-Systemd-실행하기-도커의-한계에-도전하다"
pubDate: "2025-02-21T13:34:54.024Z"
updatedDate: "2026-12-02T14:27:28.579Z"
tags: ["Docker", "systemd", "Linux", "RockyLinux", "Debugging"]
velogUrl: "https://velog.io/@dkvlg/Docker-컨테이너에서-Systemd-실행하기-도커의-한계에-도전하다"
draft: false
---

![Docker logo](/images/posts/2025-02-21-3000d6ae/img-01.png)

By convention, a Docker container runs a single foreground process. Sometimes, though, you need a container that behaves much closer to a full Linux host—running **systemd** as PID 1, generating **core dumps** for `gdb`, tracing syscalls with `strace`, and talking directly to a **NIC (Network Interface Controller)**.

Here are the exact Dockerfile and runtime flags I used to make all four work inside a Docker container.

---

## 1. Why systemd Inside Docker Is Discouraged

Docker was built for lightweight, single-process application containers without an init system (`systemd`, `SysVinit`, etc.). Running `systemd` as PID 1 goes against that grain for three practical reasons:

- `systemd` relies heavily on `cgroups`, which can conflict with Docker's own `cgroups` layout.
- Docker expects one main process lifecycle, so container stop/restart semantics can behave unexpectedly with an init tree.
- Full `systemd` inside Docker typically needs `--privileged`, which widens the container's security surface.

Even so, there are debugging and systems-testing environments where having `systemd` plus full Linux diagnostics in a disposable container is genuinely useful—so let's wire it up cleanly.

---

## 2. Running systemd in a Docker Container

### 2.1. Writing the Dockerfile (Rocky Linux 8)

Distributions like Ubuntu, CentOS, and Arch Linux can all run `systemd`. Although I normally reach for Arch Linux, this setup uses **Rocky Linux 8** (`rockylinux/rockylinux:8.4`).

> Note: Docker Hub's official `rockylinux` image and the Rocky Linux Foundation's `rockylinux/rockylinux` image differ slightly. Based on upstream Rocky GitHub issue discussions, `rockylinux/rockylinux` is better maintained for this use case.

```dockerfile
FROM rockylinux/rockylinux:8.4

ENV container=docker

RUN (cd /lib/systemd/system/sysinit.target.wants/; for i in *; do [ $i == \
systemd-tmpfiles-setup.service ] || rm -f $i; done); \
rm -f /lib/systemd/system/multi-user.target.wants/*; \
rm -f /etc/systemd/system/*.wants/*; \
rm -f /lib/systemd/system/local-fs.target.wants/*; \
rm -f /lib/systemd/system/sockets.target.wants/*udev*; \
rm -f /lib/systemd/system/sockets.target.wants/*initctl*; \
rm -f /lib/systemd/system/basic.target.wants/*; \
rm -f /lib/systemd/system/anaconda.target.wants/*;

VOLUME [ "/sys/fs/cgroup" ]

CMD ["/usr/sbin/init"]
```

What each piece does:

- `ENV container=docker`: signals to `systemd` that it is booting inside a container.
- Pruning `.wants/` unit symlinks: removes host-only services (udev, hardware mounts, installer units) that fail or waste resources inside a container.
- `VOLUME [ "/sys/fs/cgroup" ]`: exposes the cgroups mount point `systemd` expects.
- `CMD ["/usr/sbin/init"]`: launches `systemd` as PID 1 on container start.

### 2.2. Running the Container

Launch the built image with the required privileges and cgroup mount:

```bash
docker run --rm -it \
  --privileged \
  --volume /sys/fs/cgroup:/sys/fs/cgroup:ro \
  rocky-systemd
```

> On a Rocky Linux host, mounting `/sys/fs/cgroup` as `:ro` was enough; on a WSL Ubuntu host, I noticed `systemd` needed `:rw` instead (worth investigating further if you run this under WSL).

Flag breakdown:

- `--privileged`: grants access to system namespaces, cgroups, and D-Bus primitives `systemd` requires.
- `--volume /sys/fs/cgroup:/sys/fs/cgroup:ro`: mounts the host cgroup hierarchy into the container.
- `--cgroupns=host`: on modern distributions using **cgroup v2**, Docker defaults to a private cgroup namespace, which can prevent `systemd` inside the container from seeing what it needs; passing `--cgroupns=host` resolves that.

Once inside, verify that `systemd` is healthy:

```bash
root@container# systemctl status
```

---

## 3. Enabling Core Dumps and GDB Analysis

### 3.1. Configure `core_pattern` and `ulimit`

Ensure core files are written with predictable names and no size cap:

```bash
echo "kernel.core_pattern=core.%e.%p.%t" | sudo tee /etc/sysctl.d/99-core.conf
sysctl --system
ulimit -c unlimited
```

`ulimit -c unlimited` removes the per-shell core file size limit (which often defaults to `0`).

### 3.2. Trigger a Crash and Inspect It in GDB

Test with a minimal C program that dereferences `NULL`:

```c
#include <stdio.h>

int main() {
    char *ptr = NULL;
    *ptr = 'A';  // Triggers SIGSEGV
    return 0;
}
```

Compile and run it to produce the core file:

```bash
gcc -o segfault segfault.c
./segfault
```

Then open the generated core dump in `gdb`:

```bash
gdb ./segfault core.segfault.<PID>.<TIME>
```

---

## 4. Tracing System Calls with `strace`

With the right privileges in place, `strace` works normally inside the container—both for attaching to an already-running daemon:

```bash
strace -p <PID>
```

and for launching a binary while logging every syscall to a file:

```bash
strace -o output.log ./segfault
```

---

## 5. Direct NIC Access

To let processes inside the container interact directly with network interfaces, you have two main options:

### 5.1. Share the Host Network Namespace

```bash
docker run --rm -it --network host rocky-systemd
```

This exposes the host's network interfaces directly inside the container.

### 5.2. Expose `/dev/net/tun` or Use `ipvlan` / `macvlan`

```bash
docker run --rm -it --privileged --network bridge \
  --device /dev/net/tun \
  rocky-systemd
```

In my own setup, pairing Docker's `ipvlan` / `macvlan` network drivers worked cleanly when the container needed its own isolated interface behavior.

---

## Summary

Even though Docker isn't designed around full init trees, a few targeted flags turn a container into a capable systems-debugging sandbox:

1. **systemd as PID 1:** prune host-only unit symlinks, mount `/sys/fs/cgroup` (plus `--cgroupns=host` on cgroup v2 hosts), and run `--privileged`.
2. **Core dumps & GDB:** set `kernel.core_pattern` and `ulimit -c unlimited`.
3. **Syscall tracing:** attach or launch binaries under `strace`.
4. **Network hardware/interfaces:** use `--network host`, `--device /dev/net/tun`, or `macvlan`/`ipvlan`.

*Alternatives:* `systemd-nspawn` or `LXD`/`LXC` fit full-init containers more naturally, `Podman` handles `systemd` well (though rootful mode is often needed for low-level tricks), and `QEMU` offers full VM isolation at higher overhead—but when you already have a Docker workflow, this setup gets you running fast.
