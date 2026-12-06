function object_select_value_to_list(obj: Record<string, any>[], key: string): any[] {
  let temp: any[] = []
  for (let i = 0; i < obj.length; i++) {
    temp.push(obj[i][key])
  }
  return temp
}

function isPlainObject(obj: unknown): obj is Record<string, unknown> {
  if (typeof obj !== 'object' || obj === null) return false;
  const prototype = Object.getPrototypeOf(obj);
  return prototype === null || prototype === Object.prototype;
}


export default {
  object_select_value_to_list,
  isPlainObject
}
