// Rectangle visible through a centered CSS object-fit: cover video preview.
export function visibleCameraRegion(
  width: number,
  height: number,
  previewWidth: number,
  previewHeight: number,
) {
  if (previewWidth <= 0 || previewHeight <= 0) return { x: 0, y: 0, width, height }
  const scale = Math.max(previewWidth / width, previewHeight / height)
  const cropWidth = Math.min(width, Math.round(previewWidth / scale))
  const cropHeight = Math.min(height, Math.round(previewHeight / scale))
  return {
    x: Math.floor((width - cropWidth) / 2),
    y: Math.floor((height - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight,
  }
}
