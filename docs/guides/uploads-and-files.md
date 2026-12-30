# Uploads and file responses

## File uploads (`multipart/form-data`)

`c.form_file(name)` returns the first uploaded file part named `name`, `c.form_files(name)`
returns all of them, and `c.post_form(name)` / `c.post_form_array(name)` / `c.multipart_value(name)`
read plain text fields of a multipart body (as well as urlencoded forms). A part is a `FormPart`:

```blood
pub struct FormPart {
    pub name: str,          // form field name
    pub filename: str,      // client file name ("" for plain fields)
    pub content_type: str,  // part Content-Type or ""
    pub data: Vec<u8>,      // raw bytes
}

fn upload(mut c: vein.Context) {
    let .Some(file) = c.form_file("avatar") else {
        c.string(400u16, "avatar is required")
        return
    }
    let saved_as: str = "uploads/${file.filename}"
    let declared_type: str = file.content_type.clone()
    c.save_uploaded_file(move file, saved_as.clone())   // layer writes the file after the chain
    c.json(201u16, Uploaded { path: saved_as, content_type: declared_type })
}
```

`c.save_uploaded_file(move file, dest_path)` queues the write; the `VeinApp` layer performs all
queued writes (through `std.sys.Fs.write`) after the handler chain finishes. If a write fails the
layer replaces the response with `500` and `failed to save uploaded file`. The multipart parser
is self-contained in `binding/multipart.blood` (boundary splitting, quoted boundaries, `filename`/`name`
parameters, per-part headers); malformed bodies yield the parts parsed so far.

**Streaming uploads to disk (`c.save_uploads`).** For large files, queue a post-chain upload plan
instead of copying parts into memory. After the handler chain returns (so `basic_auth`/CORS/etc.
middleware that aborts prevents any disk write), the layer scans the multipart body and writes
selected file parts to disk in 64 KiB chunks through a temp file and atomic rename, then answers
with JSON metadata:

```blood
fn upload(mut c: vein.Context) {
    c.save_uploads(201u16, vein.UploadConfig {
        dir: "uploads",                  // created recursively when missing
        fields: ["avatar"],              // empty = every file part
        max_file_bytes: 5_000_000u64,    // 0 = no per-file cap (server max_body still applies)
        keep_filenames: true,            // false = upload-<n>.bin
        prefix: "",                      // optional saved-name prefix
        allowed_types: ["image/png", "image/*"],   // empty = any Content-Type
        allowed_extensions: ["png", "jpg"],        // empty = any extension
        max_total_bytes: 20_000_000u64,            // 0 = no combined batch cap
    })
}
```

The response body is `UploadBatch { files: Vec<UploadedFile> }`, each file carrying
`{ field, filename, path, content_type, size }`. Client file names are reduced to their base
name, unsafe characters become `_`, and collisions get a `-<n>` suffix before the extension.
`allowed_types` matches media types (`image/png`, `image/*`, `*/*`; parameters are ignored) and
`allowed_extensions` matches the client filename extension case-insensitively with or without a
leading dot; a selected part failing either check removes files already written in that batch
and answers `415` `unsupported upload type`. Errors answer `400` `invalid multipart body`,
`413` `uploaded file too large` (per-file or `max_total_bytes` cap; files already written in
that batch are removed), `415` `unsupported upload type`, or `500` `failed to save uploaded file`.
This works on both
`VeinApp` and `VeinExchange`. Because `pkg/http` 0.0.28 still buffers the raw request body before
`Exchange.handle` (`BodyPlan.Spool` / `CompletedBody.Spooled` are reserved in this compiler),
vein no longer copies whole parts but the initial socket read is still buffered by `pkg/http`.

**Temporary uploads (`TempFile`).** For scratch uploads that should disappear automatically:

```blood
fn scratch(mut c: vein.Context) {
    let .Some(file) = c.form_file("doc") else { c.string(400u16, "doc required"); return }
    let tmp: vein.TempFile = c.save_temp_upload(move file, "tmp")
    // tmp.path, tmp.filename, tmp.size; the server writes the file after the handler chain
    c.json(201u16, tmp)
}
```

`save_temp_upload(move file, dir = "vein-tmp")` queues the part for writing under `dir` (created
recursively when missing) as `vein-<random>-<sanitized name>` and schedules it for deletion after
the response is built. Call `c.keep_temp_file(tmp.path)` before returning to keep the file. The
returned `TempFile { path, filename, size }` is JSON-serializable, so it can be echoed as
metadata. Deletion is skipped for the file being served by that response and happens on both
`VeinApp` and `VeinExchange`.

## Serving files from handlers (`c.file`)

`c.file(path)` and `c.file_attachment(path, filename)` queue a file to be served
by the layer through `http.serve_file`: `HEAD`, `Range`, `ETag`/`If-None-Match`, content sniffing
and `404` for a missing file all behave like static mounts, and headers/Content-Disposition set
by the handler or middleware are kept. The layer needs `std.sys.Fs` (already required by
`VeinApp`; `std.sys.MemFs()` in tests).
