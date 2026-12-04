/** iPhone 相册里的原图常是 HEIC：扩展名与 MIME 都不统一，两样都看。 */
export function looksHeic(file: { name: string; type: string }): boolean {
  return /^image\/hei[cf]$/i.test(file.type) || /\.(hei[cf])$/i.test(file.name)
}
