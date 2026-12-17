---
title: "Building a Rust gRPC Service with Tonic"
description: "Walking through protobuf codegen with tonic-build, implementing an async Tonic gRPC server and client in Rust, and calling it from a browser via gRPC-Web."
slug: "rust-grpc-with-tonic"
lang: "en"
translationOf: "Rust-gRPC-with-Tonic"
pubDate: "2025-11-02T19:42:55.187Z"
updatedDate: "2026-12-10T08:30:46.633Z"
tags: ["Rust", "gRPC", "Tonic"]
velogUrl: "https://velog.io/@dkvlg/Rust-gRPC-with-Tonic"
draft: false
---

**Today's goal:** spin up a minimal async gRPC server and client in Rust using `tonic`, and call it from a browser frontend over gRPC-Web.

This walkthrough follows the example repositories from [Tonic makes gRPC in Rust stupidly simple](https://www.youtube.com/watch?v=kerKXChDmsE&t=7s):

- Rust server/client: [`dreamsofcode-io/grpcalculator-rs`](https://github.com/dreamsofcode-io/grpcalculator-rs)
- Web frontend: [`dreamsofcode-io/grpcalculator-web`](https://github.com/dreamsofcode-io/grpcalculator-web)

Note that the video tutorial has minor dependency drift, whereas cloning the patched GitHub repositories works out of the box.

---

## Defining the `.proto` Schema

```proto
syntax = "proto3";

package calculator;

service Calculator {
  rpc Add(CalculationRequest) returns (CalculationResponse);
  rpc Divide(CalculationRequest) returns (CalculationResponse);
}

message CalculationRequest {
  int64 a = 1;
  int64 b = 2;
}

message CalculationResponse { int64 result = 1; }

service Admin {
  rpc GetRequestCount(GetCountRequest) returns (CounterResponse);
}

message GetCountRequest {}

message CounterResponse { uint64 count = 1; }
```

This defines a `Calculator` service with two RPCs (`Add` and `Divide`) taking two `int64` fields (`a`, `b`) and returning a single `int64` `result`, alongside an `Admin` service for checking request counts. Up to here, everything is language-agnostic gRPC setup.

---

## Code Generation in `build.rs`

```rust
use std::error::Error;
use std::{env, path::PathBuf};

fn main() -> Result<(), Box<dyn Error>> {
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());

    tonic_build::configure()
        .file_descriptor_set_path(out_dir.join("calculator_descriptor.bin"))
        .compile(&["proto/calculator.proto"], &["proto"])?;

    tonic_build::compile_protos("proto/calculator.proto")?;

    Ok(())
}
```

```toml
# Cargo.toml
[build-dependencies]
tonic-build = "0.11"
```

Unlike a pure-Rust Cargo build, gRPC projects invoke the external `protoc` compiler to turn `.proto` definitions into Rust modules. Adding `tonic-build` under `[build-dependencies]` and wiring `build.rs` lets Cargo run `protoc` automatically before compiling your crate.

---

## Implementing the gRPC Client

```rust
use proto::calculator_client::CalculatorClient;
use std::error::Error;

pub mod proto {
    tonic::include_proto!("calculator");
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let url = "http://[::1]:50051";
    let mut client = CalculatorClient::connect(url).await?;

    let req = proto::CalculationRequest { a: 4, b: 5 };
    let request = tonic::Request::new(req);

    let response = client.add(request).await?;

    println!("Response: {:?}", response.get_ref().result);

    Ok(())
}
```

Declaring `pub mod proto { tonic::include_proto!("calculator"); }` pulls the generated structs and client stubs straight into scope.

![Generated CalculatorClient struct and connect() implementation from tonic-build](/images/posts/2025-11-02-5f0b7ee0/img-01.png)

As shown in the generated code above (`/// Generated client implementations.`), `tonic-build` emits `CalculatorClient<T>` with an async `connect` constructor and typed methods like `add()` ready to call.

---

## Implementing the gRPC Server

The server takes a few more moving parts, though `tonic-build` handles the boilerplate here too.

![Generated async_trait Calculator trait in calculator.rs](/images/posts/2025-11-02-5f0b7ee0/img-02.png)

In the generated `calculator.rs`, every `service` in the `.proto` file becomes an async Rust trait (`Calculator`). To serve RPCs, you define a struct holding your state and implement that generated trait for it:

![Implementing the generated Calculator trait on CalculatorService](/images/posts/2025-11-02-5f0b7ee0/img-03.png)

Then instantiate your service struct in `main`:

![Instantiating CalculatorService with shared state](/images/posts/2025-11-02-5f0b7ee0/img-04.png)

Finally, wrap the service in `CalculatorServer::new(calc)` (and `tonic_web::enable(...)` when serving browsers over gRPC-Web) and register it on `Server::builder()`:

![Registering CalculatorServer and tonic_web on Tonic's Server builder](/images/posts/2025-11-02-5f0b7ee0/img-05.png)

Once `add_service(...)` and `.serve(addr).await?` run, the Tonic server is ready to handle requests.

---

## Calling the Rust Server from a Web Client

One of gRPC's main advantages is cross-language interoperability: any client speaking the `.proto` contract can call the server directly.

Clone [`dreamsofcode-io/grpcalculator-web`](https://github.com/dreamsofcode-io/grpcalculator-web) and start the dev server with whichever JS runtime you prefer:

```bash
vite run dev
# or
npm run dev
# or
bun run dev
```

![React calculator frontend connected to the Rust gRPC-Web backend](/images/posts/2025-11-02-5f0b7ee0/img-06.png)

On the React side, the client connects over gRPC-Web transport, instantiates the generated `CalculatorClient`, and invokes `add` as if it were a local async call.

![Calculator web UI displaying the computed result returned from Rust](/images/posts/2025-11-02-5f0b7ee0/img-07.png)

In browser DevTools, you can see the `POST http://[::1]:50051/calculator.Calculator/Add` request returning `200 OK` with `Content-Type: application/grpc-web-text+proto`.

![Browser DevTools network tab inspecting the gRPC-Web request and response headers](/images/posts/2025-11-02-5f0b7ee0/img-08.png)

---

Between `tonic-build`'s trait generation and `tonic-web` for browser support, standing up an end-to-end gRPC service in Rust takes very little glue code.
