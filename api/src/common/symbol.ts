import { BadRequestException, type PipeTransform } from '@nestjs/common';

export const SYMBOL_PATTERN = /^[A-Z0-9&.-]{1,20}$/;

export const normaliseSymbol = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Path-param pipe: upper-cases the symbol and rejects anything that can't be one. */
export class ParseSymbolPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const symbol = normaliseSymbol(value) as string;
    if (!SYMBOL_PATTERN.test(symbol)) {
      throw new BadRequestException(`'${value}' is not a valid symbol. Use 1–20 letters, digits, '&', '.' or '-'.`);
    }
    return symbol;
  }
}
