# ComfyUI workflows

API-format workflows ("Save (API Format)") to load in your own ComfyUI. A workflow file holds
nodes only: ComfyUI refuses a prompt with any other top-level key, so the notes are here.

## `trellis2-low-vram.json`

TRELLIS.2 image → textured GLB for 6–12 GB cards: GGUF Q4_K_M weights, models offloaded between
stages, 20 k triangles, 1024² texture.

- **Nodes:** `github.com/Aero-Ex/ComfyUI-Trellis2-GGUF` (MIT) at commit
  `b3b9e951874c5fb5c936566c93b908299be08b2c`; weights `Aero-Ex/Trellis2-GGUF` (from
  `microsoft/TRELLIS.2-4B`, MIT). `t3d setup gpu-min` installs both.
- **Fill in by hand:** `{{image}}` = the file name of the photo in ComfyUI's `input/` folder;
  `{{seed}}` = a number.
- **Status:** untested; written against the node pack's `INPUT_TYPES` at that commit. Run it once in
  ComfyUI first. `comfyAdapter` cannot run it yet: it serves `image` and `texture` workflows and
  uploads no input files. Import the exported GLB instead
  ([Import](../../docs/idea/21-import.md)).
- **Smaller cards (4–6 GB):** `pipeline_type` `"512"` and `texture_size` 512. Still out of memory:
  keep `use_tiled_decoder` true and close other GPU apps.
