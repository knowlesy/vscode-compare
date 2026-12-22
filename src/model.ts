// Letters and base. A letter is a slot, 0 to 3 for A to D; the base is a role held by one ticked file.

export const LETTERS = 'ABCD';
export const MAX_FILES = LETTERS.length;

export class Model {
  readonly slots: (string | null)[] = [null, null, null, null];
  private base = 0;

  /** `baseTakesA` is the "a new base also takes the letter A" option. */
  constructor(private baseTakesA = false) {}

  /** Slots in use, lowest letter first. */
  active(): number[] {
    return this.slots.flatMap((file, i) => (file === null ? [] : [i]));
  }

  get full(): boolean { return this.active().length >= MAX_FILES; }

  slotOf(file: string): number { return this.slots.indexOf(file); }

  /** The base's slot, or -1 when nothing is ticked. */
  baseSlot(): number { return this.active().length ? this.base : -1; }

  /** Gives the file the lowest free letter. False when all four are taken. */
  tick(file: string): boolean {
    if (this.slotOf(file) >= 0) { return true; }
    const free = this.slots.indexOf(null);
    if (free < 0) { return false; }
    this.slots[free] = file;
    this.normalize();
    return true;
  }

  untick(file: string): void {
    const i = this.slotOf(file);
    if (i < 0) { return; }
    this.slots[i] = null;
    this.normalize();
  }

  clear(): void {
    this.slots.fill(null);
    this.base = 0;
  }

  makeBase(slot: number): void {
    if (this.slots[slot] == null) { return; }
    if (this.baseTakesA) { this.moveToA(slot); } else { this.base = slot; }
  }

  /** Moves a file to another letter, swapping when that letter is taken. The base stays with its file. */
  changeLetter(from: number, to: number): void {
    if (from === to || this.slots[from] == null || !(to in this.slots)) { return; }
    const baseFile = this.slots[this.base];
    this.swap(from, to);
    this.base = this.slots.indexOf(baseFile);
    this.normalize();
  }

  setBaseTakesA(on: boolean): void {
    this.baseTakesA = on;
    if (on && this.active().length) { this.moveToA(this.base); }
  }

  private swap(a: number, b: number): void {
    [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]];
  }

  private moveToA(slot: number): void {
    this.swap(slot, 0);
    this.base = 0;
  }

  private normalize(): void {
    const active = this.active();
    if (!active.length) {
      this.base = 0;
    } else if (this.baseTakesA) {
      if (this.slots[0] === null) { this.moveToA(active[0]); }
      this.base = 0;
    } else if (!active.includes(this.base)) {
      this.base = active[0];
    }
  }
}
