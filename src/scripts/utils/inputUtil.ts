const integer = (event: Event) => {
  const target = event.target as HTMLInputElement
  const inputValue = target.value;

  if (inputValue === '') return;

  const parsedInt = parseInt(inputValue, 10);
  if (isNaN(parsedInt)) {
    target.value = '';
  } else {
    target.value = String(parsedInt);
  }
}

export default {
  integer
}
