const 属性 = {
  'avatar.circle':'assistant_avatar',
  'avatar.square':'assistant_square',
  'avatar.portrait':'assistant_cover',
  'author.avatar':'authorAvatar',
}

const 图片类型 = /^image\/(png|jpeg|webp|gif)$/
const 文本 = value=>typeof value==='string' ? value : ''

export function 头像槽引用(record) {
  return {
    'avatar.circle':文本(record.persona?.assistant_avatar ?? record.avatar),
    'avatar.square':文本(record.persona?.assistant_square),
    'avatar.portrait':文本(record.persona?.assistant_cover),
    'author.avatar':文本(record.authorAvatar),
  }
}

export async function 更新原生头像(characters,{characterId,expected,changes}) {
  if (typeof characters?.list!=='function' || typeof characters.update!=='function') {
    return {status:'unavailable',error:'当前宿主未提供角色头像更新接口'}
  }
  const rejected = {status:'rejected',error:'角色头像内容或槽位无效'}
  const keys = Object.keys(changes ?? {})
  if (typeof characterId!=='string' || !/^[\w-]{1,200}$/u.test(characterId) ||
      !keys.length || keys.length!==Object.keys(expected ?? {}).length) return rejected
  const desired = {}
  for (const key of keys) {
    if (!Object.hasOwn(属性,key) || !Object.hasOwn(expected,key) || typeof expected[key]!=='string') return rejected
    const value = changes[key]
    if (value===null) {
      desired[key] = ''
      continue
    }
    if (value?.key!==key || typeof value.media_type!=='string' || !图片类型.test(value.media_type) ||
        typeof value.data!=='string' || !value.data || Buffer.from(value.data,'base64').toString('base64')!==value.data) return rejected
    desired[key] = 'data:'+value.media_type+';base64,'+value.data
  }
  const listing = characters.list()
  const catalog = typeof listing?.then==='function' ? await listing : listing
  const current = catalog?.items?.find(item=>item.id===characterId)
  if (!current) return {status:'conflict',error:'找不到绑定角色'}
  const refs = 头像槽引用(current)
  if (keys.some(key=>refs[key]!==expected[key])) return {status:'conflict',error:'宿主头像已变化，请重新预览'}
  const next = {...current,persona:{...current.persona}}
  for (const key of keys) {
    if (key==='author.avatar') next.authorAvatar = desired[key]
    else next.persona[属性[key]] = desired[key]
    if (key==='avatar.circle') next.avatar = desired[key]
  }
  const result = await characters.update(next)
  return result?.items?.some(item=>item.id===characterId) ? {status:'applied',characterId} :
    {status:'uncertain',error:'宿主未返回原角色，请重新预览'}
}
