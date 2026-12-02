import a from 'pkg-01';
import b from 'pkg-02';
import c from 'pkg-03';
import d from 'pkg-04';
import e from 'pkg-05';
import f from 'pkg-06';
import g from 'pkg-07';
import h from 'pkg-08';
import i from 'pkg-09';
import j from 'pkg-10';
import k from 'pkg-11';
import l from 'pkg-12';
import m from 'pkg-13';
import n from 'pkg-14';
import o from 'pkg-15';
import p from 'pkg-16';

export function ExternalImports() {
  return <div>{String(a ?? b ?? c ?? d ?? e ?? f ?? g ?? h ?? i ?? j ?? k ?? l ?? m ?? n ?? o ?? p)}</div>;
}
