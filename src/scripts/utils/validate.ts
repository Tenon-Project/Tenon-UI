function validateEmail(email: string): boolean {
  // RFC 1035 限制每个 DNS 标签最多为 63 个八位组。
  const pattern = /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,63})+$/;
  return pattern.test(email);
}

function validateIpAddress(ip_address: string): boolean {
  const pattern = /^((?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9]))$|^((?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}|((?:[A-Fa-f0-9]{1,4}:){1,7}|:)|((?:[A-Fa-f0-9]{1,4}:){1,6}:|:(:[A-Fa-f0-9]{1,4}){1,6})|((?:[A-Fa-f0-9]{1,4}:){1,5}(:[A-Fa-f0-9]{1,4}){1,2})|((?:[A-Fa-f0-9]{1,4}:){1,4}(:[A-Fa-f0-9]{1,4}){1,3})|((?:[A-Fa-f0-9]{1,4}:){1,3}(:[A-Fa-f0-9]{1,4}){1,4})|((?:[A-Fa-f0-9]{1,4}:){1,2}(:[A-Fa-f0-9]{1,4}){1,5})|(?:[A-Fa-f0-9]{1,4}:)((:[A-Fa-f0-9]{1,4}){1,6}))$/
  return pattern.test(ip_address)
}

function validateSubnetMask(subnet_mask: string): boolean {
  const pattern = /^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\/(3[0-2]|[12]?[0-9])$/
  return pattern.test(subnet_mask)
}

function validate_MAC(MAC: string): boolean {
  const pattern = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/
  return pattern.test(MAC)
}

export default {
  validateEmail,
  validateIpAddress,
  validateSubnetMask,
  validate_MAC
}
