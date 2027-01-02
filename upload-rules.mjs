// Shared by the form and the server. Storage paths never use a visitor's filename.
export const formats = {
  'image/jpeg':'jpg', 'image/png':'png', 'image/gif':'gif', 'image/webp':'webp',
  'image/heic':'heic', 'image/heif':'heif', 'image/avif':'avif',
  'video/mp4':'mp4', 'video/quicktime':'mov', 'video/webm':'webm', 'video/x-m4v':'m4v'
};
export const consent = 'I have the right to share these files and give New Bern 29 TV permission to broadcast and rebroadcast them.';
export const reviewOnly = 'Leave this unchecked for private review only.';

export function fileProblem(files) {
  if (!Array.isArray(files) || !files.length) return 'Choose at least one photo or video.';
  if (files.length>5) return 'Choose up to 5 files at a time.';
  let total = 0;
  for (const file of files) {
    if (!file || typeof file.name!=='string' || !file.name.trim() || file.name.length>255 ||
        typeof file.type!=='string' || !Object.hasOwn(formats,file.type)) {
      return 'Choose a supported photo or video format.';
    }
    if (!Number.isSafeInteger(file.size) || file.size<=0) return 'Choose a file that isn’t empty.';
    if (file.size>250_000_000) return 'Each file must be 250 MB or smaller.';
    total += file.size;
  }
  if (total>500_000_000) return 'Send up to 500 MB at once. Try sending fewer files.';
  return '';
}
