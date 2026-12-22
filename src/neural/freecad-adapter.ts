// freecadAdapter: the `cad` task on FreeCAD (`freecadcmd`, its Part and MeshPart modules and its own
// OCCT), running the same examples/cad scripts and program as cadAdapter (build123d), plus FCStd
// import. Default executable: ~/.ts23d/freecad/usr/bin/freecadcmd (the extracted AppImage, see
// examples/cad/README.md), else `freecadcmd` on PATH. Its bytes differ from build123d's (another
// OCCT), and so does its model id.

import type { NeuralAdapter } from './adapter.ts';
import { type CadAdapterOptions, cadToolAdapter } from './cad-adapter.ts';
import { tierFile } from './tool-home.ts';

/** The FreeCAD release the scripts were run on. */
export const FREECAD_VERSION = '26.3.0';

export function freecadAdapter(o: CadAdapterOptions = {}): NeuralAdapter {
  return cadToolAdapter(
    {
      backend: 'freecad',
      exes: async () => [await tierFile('freecad/usr/bin/freecadcmd'), 'freecadcmd'],
      versionArgs: [
        '-c',
        "import FreeCAD, Part; print('FreeCAD', '.'.join(FreeCAD.Version()[:3]), 'OCCT', Part.OCC_VERSION)",
      ],
      versionRe: /FreeCAD (\S+ OCCT \S+)/,
      licence: 'LGPL-2.1-or-later (FreeCAD, OCCT)',
      setup: 'install FreeCAD: extract the AppImage into ~/.ts23d/freecad (examples/cad/README.md)',
    },
    o,
  );
}
