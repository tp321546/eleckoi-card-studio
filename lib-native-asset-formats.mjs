// ElecKoi 0.3.1 product-shared contracts/characterAssets.ts.
const formats = [
  ['image',{png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',
    svg:'image/svg+xml',avif:'image/avif',bmp:'image/bmp',ico:'image/x-icon'}],
  ['video',{mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',mkv:'video/x-matroska',m4v:'video/mp4',ogv:'video/ogg'}],
  ['audio',{mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac',aac:'audio/aac',m4a:'audio/mp4',opus:'audio/ogg'}],
  ['model',{glb:'model/gltf-binary',gltf:'model/gltf+json',vrm:'model/gltf-binary',obj:'model/obj',fbx:'application/octet-stream',
    stl:'model/stl',ply:'application/octet-stream',zip:'application/zip'}],
]

export function characterAssetFormat(name) {
  if (typeof name!=='string' || !name.includes('.')) return
  const ext = name.split('.').at(-1).toLowerCase()
  for (const [type,mimes] of formats) if (Object.hasOwn(mimes,ext)) return {type,mimeType:mimes[ext]}
}

export const characterAssetAccept = formats.flatMap(([,extensions])=>Object.keys(extensions).map(ext=>'.'+ext)).join(',')
