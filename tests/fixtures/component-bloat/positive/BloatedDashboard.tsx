import { useState, useMemo } from 'react';

export function BloatedDashboard({ orgId }: { orgId: string }) {
  // Island 1: filters + query
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Island 2: row selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Island 3: modal draft
  const [modalOpen, setModalOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');

  const filteredSummary = useMemo(() => `${orgId}:${query}:${statusFilter}`, [orgId, query, statusFilter]);

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openEditor = () => {
    setModalOpen(true);
    setDraftTitle('New item');
  };

  const resetFilters = () => {
    setQuery('');
    setStatusFilter('all');
  };

  const pad01 = filteredSummary + '-01';
  const pad02 = pad01 + '-02';
  const pad03 = pad02 + '-03';
  const pad04 = pad03 + '-04';
  const pad05 = pad04 + '-05';
  const pad06 = pad05 + '-06';
  const pad07 = pad06 + '-07';
  const pad08 = pad07 + '-08';
  const pad09 = pad08 + '-09';
  const pad10 = pad09 + '-10';
  const pad11 = pad10 + '-11';
  const pad12 = pad11 + '-12';
  const pad13 = pad12 + '-13';
  const pad14 = pad13 + '-14';
  const pad15 = pad14 + '-15';
  const pad16 = pad15 + '-16';
  const pad17 = pad16 + '-17';
  const pad18 = pad17 + '-18';
  const pad19 = pad18 + '-19';
  const pad20 = pad19 + '-20';
  const pad21 = pad20 + '-21';
  const pad22 = pad21 + '-22';
  const pad23 = pad22 + '-23';
  const pad24 = pad23 + '-24';
  const pad25 = pad24 + '-25';
  const pad26 = pad25 + '-26';
  const pad27 = pad26 + '-27';
  const pad28 = pad27 + '-28';
  const pad29 = pad28 + '-29';
  const pad30 = pad29 + '-30';
  const pad31 = pad30 + '-31';
  const pad32 = pad31 + '-32';
  const pad33 = pad32 + '-33';
  const pad34 = pad33 + '-34';
  const pad35 = pad34 + '-35';
  const pad36 = pad35 + '-36';
  const pad37 = pad36 + '-37';
  const pad38 = pad37 + '-38';
  const pad39 = pad38 + '-39';
  const pad40 = pad39 + '-40';
  const pad41 = pad40 + '-41';
  const pad42 = pad41 + '-42';
  const pad43 = pad42 + '-43';
  const pad44 = pad43 + '-44';
  const pad45 = pad44 + '-45';
  const pad46 = pad45 + '-46';
  const pad47 = pad46 + '-47';
  const pad48 = pad47 + '-48';
  const pad49 = pad48 + '-49';
  const pad50 = pad49 + '-50';
  const pad51 = pad50 + '-51';
  const pad52 = pad51 + '-52';
  const pad53 = pad52 + '-53';
  const pad54 = pad53 + '-54';
  const pad55 = pad54 + '-55';
  const pad56 = pad55 + '-56';
  const pad57 = pad56 + '-57';
  const pad58 = pad57 + '-58';
  const pad59 = pad58 + '-59';
  const pad60 = pad59 + '-60';
  const pad61 = pad60 + '-61';
  const pad62 = pad61 + '-62';
  const pad63 = pad62 + '-63';
  const pad64 = pad63 + '-64';
  const pad65 = pad64 + '-65';
  const pad66 = pad65 + '-66';
  const pad67 = pad66 + '-67';
  const pad68 = pad67 + '-68';
  const pad69 = pad68 + '-69';
  const pad70 = pad69 + '-70';
  const pad71 = pad70 + '-71';
  const pad72 = pad71 + '-72';
  const pad73 = pad72 + '-73';
  const pad74 = pad73 + '-74';
  const pad75 = pad74 + '-75';
  const pad76 = pad75 + '-76';
  const pad77 = pad76 + '-77';
  const pad78 = pad77 + '-78';
  const pad79 = pad78 + '-79';
  const pad80 = pad79 + '-80';
  const pad81 = pad80 + '-81';
  const pad82 = pad81 + '-82';
  const pad83 = pad82 + '-83';
  const pad84 = pad83 + '-84';
  const pad85 = pad84 + '-85';
  const pad86 = pad85 + '-86';
  const pad87 = pad86 + '-87';
  const pad88 = pad87 + '-88';
  const pad89 = pad88 + '-89';
  const pad90 = pad89 + '-90';
  const pad91 = pad90 + '-91';
  const pad92 = pad91 + '-92';
  const pad93 = pad92 + '-93';
  const pad94 = pad93 + '-94';
  const pad95 = pad94 + '-95';
  const pad96 = pad95 + '-96';
  const pad97 = pad96 + '-97';
  const pad98 = pad97 + '-98';
  const pad99 = pad98 + '-99';
  const pad100 = pad99 + '-100';
  const pad101 = pad100 + '-101';
  const pad102 = pad101 + '-102';
  const pad103 = pad102 + '-103';
  const pad104 = pad103 + '-104';
  const pad105 = pad104 + '-105';
  const pad106 = pad105 + '-106';
  const pad107 = pad106 + '-107';
  const pad108 = pad107 + '-108';
  const pad109 = pad108 + '-109';
  const pad110 = pad109 + '-110';
  const pad111 = pad110 + '-111';
  const pad112 = pad111 + '-112';
  const pad113 = pad112 + '-113';
  const pad114 = pad113 + '-114';
  const pad115 = pad114 + '-115';
  const pad116 = pad115 + '-116';
  const pad117 = pad116 + '-117';
  const pad118 = pad117 + '-118';
  const pad119 = pad118 + '-119';
  const pad120 = pad119 + '-120';
  const pad121 = pad120 + '-121';
  const pad122 = pad121 + '-122';
  const pad123 = pad122 + '-123';
  const pad124 = pad123 + '-124';
  const pad125 = pad124 + '-125';
  const pad126 = pad125 + '-126';
  const pad127 = pad126 + '-127';
  const pad128 = pad127 + '-128';
  const pad129 = pad128 + '-129';
  const pad130 = pad129 + '-130';

  return (
    <section>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
        <option value="all">All</option>
      </select>
      <button onClick={resetFilters}>Reset</button>
      <button onClick={() => toggleRow('1')}>Toggle {selectedIds.length}</button>
      <button onClick={openEditor}>New</button>
      {modalOpen ? (
        <input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
      ) : null}
      <footer>{pad130}</footer>
    </section>
  );
}
