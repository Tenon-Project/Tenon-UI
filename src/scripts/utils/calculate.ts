import format from "@/scripts/utils/format";

function calculate_percentage(current_value: number, maximum_value: number, index = 1): string {
  const value = (current_value / maximum_value) * 100
  return Number.isFinite(value) ? value.toFixed(index) : '0'
}

export default {calculate_percentage};
