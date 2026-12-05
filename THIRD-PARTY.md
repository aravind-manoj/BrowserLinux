# Third-Party Notices

BrowserLinux's original code is available under the [MIT license](LICENSE).
Third-party components are distributed under their respective licenses.

## Notices in the extension archive

- `licenses/bundle-*.md` lists packages in each JavaScript build and the license
  texts provided by those packages.
- `licenses/mit-notices.txt` includes upstream MIT notices for WXT,
  react-remove-scroll-bar, shadcn/ui, and Vite's runtime.
- `licenses/tailwindcss.txt` and `licenses/tw-animate-css.txt` cover the
  stylesheet dependencies.
- `licenses/magic-ui.txt` covers the adapted Flickering Grid component.
- `linux/unkernel/LICENSE`, `linux/unkernel/LICENSE-MIT`, and
  `linux/unkernel/THIRD-PARTY.md` contain the notices distributed by Unkernel.

## Unkernel

The archive bundles Unkernel's MIT-licensed JavaScript SDK and its
GPL-2.0-or-later graphics modules (`virgl.mjs`, `virgl.wasm`, and
`kwvk-naga.wasm`). BrowserLinux downloads the selected kernel and Linux image
from Unkernel releases when requested. Each image's packages retain their
own licenses. [Unkernel third-party notices](https://github.com/pithings/unkernel/blob/main/THIRD-PARTY.md)

The bundled graphics modules currently come from Unkernel
`0.3.0-261130-3ef745b`. [Upstream source revision](https://github.com/pithings/unkernel/commit/3ef745b) · [Matching release](https://github.com/pithings/unkernel/releases/tag/v0.3.0-261130-3ef745b)

When publishing an extension ZIP, keep the packaged notices and make the
complete corresponding source for the shipped GPL modules available with the
release, including patches and build scripts. Update the source revision above
when changing the pinned Unkernel dependency. [GPL v2, Section 3](https://opensource.org/license/gpl-2.0)
