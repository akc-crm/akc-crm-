// Creation time is the only recency criterion. Lesson date, approval and edits
// must not move an older Show ahead of a newly registered one.
export function orderPtShowQuery(query) {
 return query.order('created_at', {ascending:false, nullsFirst:false})
  .order('id', {ascending:false});
}

function creationTime(show) {
 const time=Date.parse(show.created_at || '');
 return Number.isFinite(time) ? time : -Infinity;
}

function subMillisecondPrecision(show) {
 // PostgreSQL timestamps can carry microseconds; JS Date keeps milliseconds.
 return (String(show.created_at || '').match(/\.(\d+)(?:Z|[+-]\d{2}:?\d{2})$/)?.[1] || '').padEnd(9,'0');
}

export function comparePtShowsNewestFirst(a,b) {
 const at=creationTime(a),bt=creationTime(b);
 if(at!==bt)return at>bt ? -1 : 1;
 if(Number.isFinite(at)) {
  const af=subMillisecondPrecision(a),bf=subMillisecondPrecision(b);
  if(af!==bf)return af>bf ? -1 : 1;
 }
 // UUID tie-break matches the database and stays stable across refreshes.
 const aid=String(a.id || ''),bid=String(b.id || '');
 return aid===bid ? 0 : (aid>bid ? -1 : 1);
}

export function sortPtShowsNewestFirst(shows) {
 return [...shows].sort(comparePtShowsNewestFirst);
}

export function upsertPtShowNewestFirst(shows,saved) {
 return sortPtShowsNewestFirst([saved,...shows.filter(s=>s.id!==saved.id)]);
}
