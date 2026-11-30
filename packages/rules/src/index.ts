import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Decimal } from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type RuleExpr = {
  op: string;
  field?: string;
  value?: string | number | boolean | null;
  args?: RuleExpr[];
};

export type RuleContext = {
  fields: Record<string, string | number | boolean | null | undefined>;
  choices?: Record<string, Record<string, string>>;
};

export class RuleError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const MAX_DEPTH = 12;
const MAX_NODES = 200;

export function evaluateRule(expr: RuleExpr, ctx: RuleContext): string | boolean | null {
  let nodes = 0;
  const walk = (node: RuleExpr, depth: number): Decimal | boolean | string | null => {
    nodes += 1;
    if (nodes > MAX_NODES) throw new RuleError('LIMIT', 'Rule is too large');
    if (depth > MAX_DEPTH) throw new RuleError('LIMIT', 'Rule is too deep');
    const args = node.args ?? [];
    switch (node.op) {
      case 'lit':
        if (typeof node.value === 'boolean') return node.value;
        if (node.value == null) return null;
        if (typeof node.value === 'number') return new Decimal(node.value);
        if (typeof node.value === 'string' && /^-?\d+(\.\d+)?$/.test(node.value)) return new Decimal(node.value);
        return node.value ?? null;
      case 'ref': {
        const raw = ctx.fields[node.field ?? ''];
        if (raw == null) return null;
        if (typeof raw === 'boolean') return raw;
        if (typeof raw === 'number') return new Decimal(raw);
        if (/^-?\d+(\.\d+)?$/.test(String(raw))) return new Decimal(String(raw));
        return String(raw);
      }
      case 'add':
      case 'sub':
      case 'mul':
      case 'div':
        return reduceArith(node.op, args.map((arg) => asDecimal(walk(arg, depth + 1), node.op)));
      case 'neg':
        return asDecimal(walk(mustOne(args), depth + 1), 'neg').neg();
      case 'round': {
        const [value, scale] = pair(args);
        return asDecimal(walk(value, depth + 1), 'round').toDecimalPlaces(asDecimal(walk(scale, depth + 1), 'round').toNumber());
      }
      case 'min':
      case 'max': {
        const values = args.map((arg) => asDecimal(walk(arg, depth + 1), node.op));
        return node.op === 'min' ? Decimal.min(...values) : Decimal.max(...values);
      }
      case 'eq':
      case 'ne':
      case 'lt':
      case 'le':
      case 'gt':
      case 'ge':
        return compare(node.op, walk(pair(args)[0], depth + 1), walk(pair(args)[1], depth + 1));
      case 'and':
        return args.every((arg) => walk(arg, depth + 1) === true);
      case 'or':
        return args.some((arg) => walk(arg, depth + 1) === true);
      case 'not':
        return walk(mustOne(args), depth + 1) !== true;
      case 'if': {
        const [test, yes, no] = triple(args);
        return walk(walk(test, depth + 1) === true ? yes : no, depth + 1);
      }
      case 'in': {
        const [value, list] = pair(args);
        const needle = canonical(walk(value, depth + 1));
        return (list.args ?? []).some((item) => canonical(walk(item, depth + 1)) === needle);
      }
      case 'dateDiffDays': {
        const [from, to] = pair(args);
        const a = Date.parse(String(walk(from, depth + 1)));
        const b = Date.parse(String(walk(to, depth + 1)));
        if (Number.isNaN(a) || Number.isNaN(b)) throw new RuleError('DATE', 'Invalid date');
        return new Decimal(Math.trunc((b - a) / 86_400_000));
      }
      case 'choice': {
        const key = canonical(walk(mustOne(args), depth + 1));
        const table = ctx.choices?.[node.field ?? ''] ?? {};
        return table[key] ?? null;
      }
      default:
        throw new RuleError('OP', `Unsupported op ${node.op}`);
    }
  };
  const value = walk(expr, 1);
  if (Decimal.isDecimal(value)) return value.toFixed();
  return value;
}

function reduceArith(op: string, values: Decimal[]): Decimal {
  if (values.length === 0) throw new RuleError('ARITY', 'Arithmetic needs values');
  return values.slice(1).reduce((left, right) => {
    if (op === 'add') return left.plus(right);
    if (op === 'sub') return left.minus(right);
    if (op === 'mul') return left.mul(right);
    if (right.isZero()) throw new RuleError('DIV_ZERO', 'Division by zero');
    return left.div(right);
  }, values[0]!);
}

function asDecimal(value: Decimal | boolean | string | null, op: string): Decimal {
  if (Decimal.isDecimal(value)) return value;
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) return new Decimal(value);
  throw new RuleError('TYPE', `${op} expects a number`);
}

function compare(op: string, left: Decimal | boolean | string | null, right: Decimal | boolean | string | null): boolean {
  if (Decimal.isDecimal(left) && Decimal.isDecimal(right)) {
    const n = left.comparedTo(right);
    if (op === 'eq') return n === 0;
    if (op === 'ne') return n !== 0;
    if (op === 'lt') return n < 0;
    if (op === 'le') return n <= 0;
    if (op === 'gt') return n > 0;
    return n >= 0;
  }
  const same = canonical(left) === canonical(right);
  if (op === 'eq') return same;
  if (op === 'ne') return !same;
  throw new RuleError('TYPE', `${op} expects numbers`);
}

function canonical(value: Decimal | boolean | string | null): string {
  if (Decimal.isDecimal(value)) return value.toFixed();
  return value == null ? 'null' : String(value);
}

function pair(args: RuleExpr[]): [RuleExpr, RuleExpr] {
  if (args.length !== 2 || !args[0] || !args[1]) throw new RuleError('ARITY', 'Expected 2 arguments');
  return [args[0], args[1]];
}

function triple(args: RuleExpr[]): [RuleExpr, RuleExpr, RuleExpr] {
  if (args.length !== 3 || !args[0] || !args[1] || !args[2]) throw new RuleError('ARITY', 'Expected 3 arguments');
  return [args[0], args[1], args[2]];
}

function mustOne(args: RuleExpr[]): RuleExpr {
  if (!args[0]) throw new RuleError('ARITY', 'Expected 1 argument');
  return args[0];
}

export type ConformanceVector = {
  name: string;
  expr: RuleExpr;
  ctx: RuleContext;
  result?: string | boolean | null;
  error?: string;
};

export function conformanceVectors(): ConformanceVector[] {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../vectors/conformance.json');
  return JSON.parse(readFileSync(file, 'utf8')) as ConformanceVector[];
}

export function hashRules(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
}
