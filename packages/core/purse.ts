/** Thrown before money would be spent beyond a ceiling, never after. */
export class OutOfBudget extends Error {}

/**
 * Money that may be spent. The highest possible price of a call is set aside before it, and the true price is
 * written down after it, so calls running side by side cannot pass the ceiling together (BLUEPRINT 5.4).
 */
export class Purse {
  readonly name: string;
  readonly cap: number;
  spent = 0;
  #held = 0;
  #waiting: (() => void)[] = [];
  readonly #within?: Purse;

  constructor(name: string, cap: number, within?: Purse) {
    if (!(cap >= 0)) throw Error(`Trần chi phí của ${name} phải là số không âm, nhận ${cap}`);
    this.name = name;
    this.cap = cap;
    this.#within = within;
  }

  /** What a new call may cost at most. */
  get left(): number {
    return Math.min(this.cap - this.spent - this.#held, this.#within?.left ?? Infinity);
  }

  /** What would be left if every call under way turned out to be free. */
  get most(): number {
    return Math.min(this.cap - this.spent, this.#within?.most ?? Infinity);
  }

  /** Resolves when the next call under way is settled. */
  settled(): Promise<void> {
    return this.#within?.settled() ?? new Promise(resolve => void this.#waiting.push(resolve));
  }

  /** Sets `usd` aside. Call the answer once, with the true price. */
  hold(usd: number): (actual: number) => void {
    if (usd > this.left) throw new OutOfBudget(this.#refusal(usd));
    const up = this.#within?.hold(usd);
    this.#held += usd;
    return actual => {
      this.#held -= usd;
      this.spent += actual;
      up?.(actual);
      for (const wake of this.#waiting.splice(0)) wake();
    };
  }

  #refusal(usd: number): string {
    const tight = this.#within && this.#within.left < usd ? this.#within : this;
    if (tight.cap === 0) return `${tight.name} chưa được phép tiêu tiền`;
    return `${tight.name} hết ngân sách: trần ${tight.cap} USD, đã tiêu ${tight.spent.toFixed(4)}, lượt gọi này có thể tốn tới ${usd.toFixed(4)}`;
  }
}
