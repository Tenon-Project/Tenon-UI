import { i18n } from '@/i18n'
import { browserDateTimeInputToApi } from '@/shared/time/datetime'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];

  const i = Math.min(Math.max(Math.floor(Math.log(bytes) / Math.log(k)), 0), sizes.length - 1);

  return Math.round(100 * (bytes / Math.pow(k, i))) / 100 + ' ' + sizes[i];
}

function formatPercentage(value: number | string): string {
  let formattedValue = parseFloat(String(value)).toFixed(1);
  formattedValue = String(Math.min(Number(formattedValue), 100));
  return formattedValue;
}

function formatTimestampToStr(timestamp: number | string | Date): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${value.year}-${value.month}-${value.day} ${value.hour}:${value.minute}:${value.second}`
}

function timeStringToSeconds(timeStr: string): number {
  const currentDate = new Date();
  const year = currentDate.getFullYear();
  const month = ('0' + (currentDate.getMonth() + 1)).slice(-2);
  const day = ('0' + currentDate.getDate()).slice(-2);
  const fullDateTimeStr = `${year}-${month}-${day}T${timeStr}`;
  const dateObj = new Date(fullDateTimeStr);
  const seconds = dateObj.getHours() * 3600 + dateObj.getMinutes() * 60 + dateObj.getSeconds();
  return seconds;
}

function secondToStr(seconds: number, t: ((key: string, params?: Record<string, any>) => string) | null = null): string {
  let hour = Math.floor(seconds / 3600);
  let minute = Math.floor((seconds - hour * 3600) / 60);
  let second = seconds - hour * 3600 - minute * 60;
  const translate = typeof t === 'function' ? t : i18n.global.t
  return translate('common.duration.hoursMinutesSeconds', {hours: hour, minutes: minute, seconds: second});
}

function convertToTimestamp(dateString: string): number | null {
  const date = new Date(dateString);

  if (isNaN(date.getTime())) {
    console.error('Invalid date string');
    return null;
  }

  return date.getTime();
}

function browserDateTimeToApi(dateString: string): string | null {
  return browserDateTimeInputToApi(dateString)
}


function maximumNumber(num: number, max = 100): number | string {
  if (num > max) {
    return max - 1 + '+'
  }
  return num
}

export default {
  formatBytes,
  formatPercentage,
  formatTimestampToStr,
  timeStringToSeconds,
  secondToStr,
  convertToTimestamp,
  browserDateTimeToApi,
  maximumNumber
}
