// Selección de elementos en HTML con la interfaz de cheerio que usa imdb.ts.
import { parseDocument } from 'htmlparser2';
import { is, selectAll } from 'css-select';
import { getAttributeValue, nextElementSibling, textContent } from 'domutils';

class Selection {
  [i: number]: any;
  length: number;
  constructor(private nodes: any[]) {
    this.length = nodes.length;
    nodes.forEach((n, i) => { this[i] = n; });
  }
  toArray() { return this.nodes; }
  first() { return new Selection(this.nodes.slice(0, 1)); }
  attr(name: string): string | undefined { return this.nodes[0] && getAttributeValue(this.nodes[0], name); }
  text(): string { return this.nodes.map((n) => textContent(n)).join(''); }
  parent() { return new Selection(this.nodes[0]?.parent ? [this.nodes[0].parent] : []); }
  find(selector: string) { return new Selection(selectAll(selector, this.nodes.flatMap((n) => n.children ?? []))); }
  next(selector: string) {
    const n = this.nodes[0] && nextElementSibling(this.nodes[0]);
    return new Selection(n && is(n, selector) ? [n] : []);
  }
}

export function load(html: string) {
  const doc = parseDocument(html);
  return (x?: string | object) => new Selection(typeof x === 'string' ? selectAll(x, doc.children as any) as any[] : x ? [x] : []);
}
