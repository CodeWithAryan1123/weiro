// The media endpoint falls back to the original for uploads without a derivative.
export function catalogueImage(src, sizes) {
  if (!/^\/api\/media\/[a-f0-9]{64}$/.test(src)) return { src };
  return { src, srcSet: src + '?width=360 360w, ' + src + ' 617w', sizes };
}
