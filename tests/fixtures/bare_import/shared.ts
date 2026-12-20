export class SharedThing {
  constructor(readonly name: string) {}
}

export const origin = "host";

let counter = 0;

export function nextCount(): number {
  counter += 1;
  return counter;
}
