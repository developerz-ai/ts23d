# Security

**Report privately. Don't open a public issue for a vulnerability.**

## Reporting

Use GitHub's private vulnerability reporting: **[Report a vulnerability](https://github.com/developerz-ai/ts23d/security/advisories/new)**. Include affected version, a minimal recipe or input that reproduces it, and impact.

| Expect | Within |
|---|---|
| Acknowledgement | 3 business days |
| Assessment + plan | 10 business days |
| Fix released | Severity-dependent; critical issues first |

## Supported versions

0.x: only the latest published version gets fixes. No backports before 1.0.

## Threat model

| Surface | Position |
|---|---|
| **Recipes are code** | Every `t3d` command that takes a recipe imports it and runs it with your user's permissions, and so does `t3d.config.ts`. That includes `t3d list` and the MCP server's tools. Treat a recipe from a stranger like any script from a stranger: read it, or run it in a sandbox / container. There is no recipe sandbox ([ADR 002](docs/decisions/002-typescript-not-json.md)) |
| Generated outputs (GLB, PNG) | Written by our own zero-dependency writers. A malformed output that crashes a consumer is a bug worth reporting |
| `importGlb` (shipped) | Parses untrusted GLB. The reader bounds accessor sizes and counts (empty accessors capped at 2^24 elements), the PNG/zip inflate is capped, and import scale is checked. Parser bugs are in scope |
| `refine`, `t3d finish --model http` (shipped) | Talk HTTP to an endpoint you configure, with a timeout (`timeoutMs`: 600 s refine, 300 s finish). Replies are read through the bounded GLB reader. Cached outputs are content-hashed. Secrets are passed by the caller, never read from ambient env |
| Neural adapters (`t3d neural run`) | Bind adapters in `t3d.config.ts`. Rodin sends PNGs and authenticated requests only to `https://api.hyper3d.com/api/v2/`. It accepts signed GLB URLs on HTTPS subdomains of `hyper3d.com` on port 443 and refuses redirects. Kubeez, Meshy and Rodin fetch results without the API key. Only Kubeez and Meshy downloads follow redirects. Every request has a deadline (60 s by default, 300 s for OpenAI-compatible images) and a reply cap (64 MB by default, 1 MiB for Rodin JSON and 256 MiB for its GLB, checked on `content-length` and on the body). Builds never touch the network ([ADR 015](docs/decisions/015-models-by-adapter.md)) |
| Model outputs | Untrusted. PNGs and GLBs go through the bounded readers and the task's validation before use (`T3D_NEURAL_OUTPUT_INVALID`), and are hashed again on every load. A recipe commits at most 12 MB of them ([ADR 014](docs/decisions/014-neural-outputs-are-cached-inputs.md)) |
| API keys | You pass them in `apiKey` or `headers`. They go over https or to this machine only, and never to a provider's download CDN. The value of every header you set counts as one, but for plain ones such as `accept` and `user-agent`. When a server repeats one in a reply, it is blanked out of errors, wait messages, model listings and records; for one shorter than 8 characters the server's whole text is withheld instead. An id that repeats one is refused, and so is an output file that holds one of 8 characters or more. A key a server re-encodes is not recognised |
| Local tools (Blender, build123d, FreeCAD, Godot, texture tools) | Started as child processes with a deadline and an output cap, in a throwaway folder. Environment variables that look like secrets are not passed on |
| Network scripts (`bun run textures`, `bun run data`) | Fetch with a 60 s timeout and a capped zip inflate; downloads are sha256-pinned. As of 2026-11 |
| Supply chain | Zero runtime dependencies ([ADR 005](docs/decisions/005-zero-runtime-deps.md)). Releases publish from GitHub Actions via npm OIDC trusted publishing with provenance; no long-lived npm token exists ([PUBLISHING.md](PUBLISHING.md)) |

## Verifying a release

```sh
npm view @developerz.ai/ts23d@<version> dist.attestations _npmUser
npm audit signatures
```

A provenance attestation from `developerz-ai/ts23d`'s `release.yml` means the tarball was built by CI from the tagged commit. A version without one was published by hand (only the one-time bootstrap should be).
