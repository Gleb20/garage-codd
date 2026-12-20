import type { InspectionMaps } from '../types.ts'

export const drivePoer = 'drive/Poer.glb'

// Имена встроенных изображений из исходного Poer.glb. Остальные карты
// и все параметры материалов у дорожной и полной версии совпадают.
export const details: InspectionMaps = {
  'Cab • stitched hide_baseColorTexture': { path: 'drive/cab.png', size: 1024, preview: 256 },
  'Cab • Poer controls_baseColorTexture': { path: 'drive/controls.png', size: 512, preview: 128 },
  'Display • 50 frames_emissiveTexture': { path: 'drive/display.png', size: 2048, preview: 256 },
}
