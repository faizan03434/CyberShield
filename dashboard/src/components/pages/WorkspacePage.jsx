import { useEffect, useState } from 'react';
import { fetchWorkspaceSummary, fetchEvaluationLabels, fetchEvents, fetchAuditVerify } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import AlertsTable from '../AlertsTable';
import { C, FONT } from '../../styles/theme';

const titles = {
  'network-events':['Network Events','Search and page through stored flow records.'],
  'threat-analytics':['Threat Analytics','Dataset labels are evaluation data, not detection inputs.'],
  'alerts':['Alert Management','Review alerts and record allowed status transitions.'],
  'db-health':['Database Health','Live PostgreSQL connection, size and table health.'],
  'query-perf':['Query Performance','Live table and index scan statistics collected by PostgreSQL.'],
  'etl':['Data Ingestion (ETL)','Batch registry with row counts, provenance and failures.'],
  'audit':['Audit Integrity','Admin-only SHA-256 chain verification.'],
  'rbac':['Access Control (RBAC)','Application roles and the role attached to your session.'],
  'recovery':['Recovery & Backup','Current WAL and archive settings; backup files are not inferred.'],
};
const card={background:C.bgCard,border:`1px solid ${C.border}`,borderRadius:10,padding:18,overflowX:'auto'};
const table={width:'100%',borderCollapse:'collapse',fontSize:13};
const th={textAlign:'left',color:C.textMuted,padding:'9px 10px',borderBottom:`1px solid ${C.border}`,whiteSpace:'nowrap'};
const td={padding:'9px 10px',borderBottom:`1px solid ${C.borderLight}`,color:C.textSecondary,verticalAlign:'top'};
const input={border:`1px solid ${C.border}`,borderRadius:6,padding:'8px 10px',fontFamily:FONT};
const btn={...input,background:C.bgCard,cursor:'pointer'};
function Table({columns,rows}) { return <div style={card}><table style={table}><thead><tr>{columns.map(c=><th style={th} key={c[0]}>{c[0]}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{columns.map((c,j)=><td style={td} key={c[0]}>{c[1](row)}</td>)}</tr>)}</tbody></table>{!rows.length&&<p>No records available.</p>}</div>; }
function fmt(v){return v==null?'—':typeof v==='number'?v.toLocaleString():v;}
function EvaluationLabels(){
 const {data,loading,error}=useApi(fetchEvaluationLabels,[]);
 const total=(data??[]).reduce((n,x)=>n+x.count,0);
 if(loading)return <p>Loading label aggregates…</p>; if(error)return <p role="alert">{error}</p>;
 return <Table columns={[["Attack category",r=>r.category],["Rows",r=>fmt(r.count)],["Share",r=>total?`${(100*r.count/total).toFixed(1)}%`:'—']]} rows={data??[]}/>;
}

export default function WorkspacePage({page,user,initialSearch=''}) {
 const {data:s,loading,error,refetch}=useApi(fetchWorkspaceSummary,[]);
 const [query,setQuery]=useState(initialSearch),[search,setSearch]=useState(initialSearch),[pageNum,setPageNum]=useState(1),[period,setPeriod]=useState('all'),[audit,setAudit]=useState(null),[auditError,setAuditError]=useState(''),[auditLoading,setAuditLoading]=useState(false);
 useEffect(()=>{setQuery(initialSearch);setSearch(initialSearch);setPageNum(1)},[initialSearch]);
 const range=period==='all'?{}:{from:new Date(Date.now()-({ '24h':24,week:168,month:720 }[period])*3600e3).toISOString(),to:new Date().toISOString()};
 const {data:eventData,loading:eventLoading,error:eventError,refetch:eventRefetch}=useApi(()=>fetchEvents({...range,page:pageNum,pageSize:50,search}),[pageNum,search,period]);
 const meta=titles[page]||['Workspace',''];
 async function verify(){setAuditLoading(true);setAuditError('');try{setAudit(await fetchAuditVerify())}catch(e){setAuditError(e.message)}finally{setAuditLoading(false)}}
 if(page==='alerts') return <div style={{fontFamily:FONT}}><h1>{meta[0]}</h1><p>{meta[1]}</p><p style={{...card,borderLeft:`4px solid ${C.medium}`}}>Completed UNSW-NB15 ETL batches are queued for automatic scoring. Attack predictions create evidence-linked alerts. Analysts can also score individual stored events; other datasets are not scored by this UNSW model. Dataset labels remain evaluation-only.</p><AlertsTable role={user?.role}/></div>;
 let body;
 if(page==='network-events') body=<><div style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap'}}><select aria-label="Event time range" style={input} value={period} onChange={e=>{setPeriod(e.target.value);setPageNum(1)}}><option value="24h">Last 24 Hours</option><option value="week">Last Week</option><option value="month">Last Month</option><option value="all">All Data</option></select><form onSubmit={e=>{e.preventDefault();setPageNum(1);setSearch(query.trim())}} style={{display:'flex',gap:8}}><input style={input} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Exact source or destination IP"/><button style={btn}>Search</button><button type="button" style={btn} onClick={()=>{setQuery('');setSearch('');setPageNum(1)}}>Clear</button></form></div>{eventLoading?<p>Loading events…</p>:eventError?<p role="alert">{eventError}</p>:<><Table columns={[["Time",r=>new Date(r.eventTime).toLocaleString()],["Source",r=>`${r.srcIp}:${r.srcPort??'—'}`],["Destination",r=>`${r.dstIp}:${r.dstPort??'—'}`],["Protocol",r=>r.protocol??'—'],["Bytes",r=>fmt(r.totalBytes)],["Label (evaluation)",r=>r.attackCategory??'Normal'],["Batch",r=>r.batchId??'—']]} rows={eventData?.items??[]}/><div style={{display:'flex',gap:12,alignItems:'center',marginTop:10}}><span>{fmt(eventData?.totalCount)} matching · page {pageNum}</span><button style={btn} disabled={pageNum<=1} onClick={()=>setPageNum(p=>p-1)}>Previous</button><button style={btn} disabled={pageNum*50>=(eventData?.totalCount??0)} onClick={()=>setPageNum(p=>p+1)}>Next</button><button style={btn} onClick={eventRefetch}>Refresh</button></div></>}</>;
 else if(page==='threat-analytics') body=<><p style={{...card,borderLeft:`4px solid ${C.blue}`}}>This breakdown uses UNSW dataset labels for evaluation only. Labels do not trigger alerts or influence detection.</p><EvaluationLabels/></>;
 else if(page==='etl') body=<><Table columns={[["Batch",r=>r.batchId],["Dataset",r=>r.dataset],["Source file",r=>r.sourceFile],["Status",r=>r.status],["Attempted",r=>fmt(r.attempted)],["Loaded",r=>fmt(r.loaded)],["Skipped",r=>fmt(r.skipped)],["Started",r=>new Date(r.startedAt).toLocaleString()],["Error",r=>r.error??'—']]} rows={s?.batches??[]}/><button style={{...btn,marginTop:10}} onClick={refetch}>Refresh batches</button></>;
 else if(page==='db-health') body=<><div style={{...card,display:'flex',gap:24,flexWrap:'wrap'}}>{[["Database",s?.database],["PostgreSQL",s?.serverVersion],["Size",s?.sizeBytes?`${(s.sizeBytes/1024**3).toFixed(2)} GB`:'—'],["Connections",fmt(s?.connections)],["CS tables",fmt(s?.tableCount)],["WAL level",s?.walLevel]].map(([a,b])=><div key={a}><small>{a}</small><div style={{fontWeight:700,marginTop:4}}>{loading?'Loading…':fmt(b)}</div></div>)}</div><h3>Largest tables</h3><Table columns={[["Table",r=>r.name],["Estimated rows",r=>fmt(r.estimatedRows)],["Seq scans",r=>fmt(r.sequentialScans)],["Index scans",r=>fmt(r.indexScans)],["Size",r=>`${(r.sizeBytes/1024**2).toFixed(1)} MB`]]} rows={s?.tables??[]}/></>;
 else if(page==='query-perf') body=<><p style={card}>PostgreSQL cumulative table scan counters below are live. Query latency percentiles and pg_stat_statements are not configured in this environment, so they are not reported as measured values.</p><Table columns={[["Relation",r=>r.name],["Estimated rows",r=>fmt(r.estimatedRows)],["Sequential scans",r=>fmt(r.sequentialScans)],["Index scans",r=>fmt(r.indexScans)],["Relation size",r=>`${(r.sizeBytes/1024**2).toFixed(1)} MB`]]} rows={s?.tables??[]}/></>;
 else if(page==='audit') body=<><p>{user?.role==='admin'?'Verification reads and recomputes the complete current audit chain.':'Audit verification is restricted to administrators; sign in as admin to run it.'}</p><button style={btn} disabled={auditLoading||user?.role!=='admin'} onClick={verify}>{auditLoading?'Verifying…':'Verify hash chain'}</button>{auditError&&<p role="alert">{auditError}</p>}{audit&&<div style={{...card,marginTop:12}}><strong>{audit.intact?'Chain verified':'Integrity issue found'}</strong><p>{fmt(audit.totalRows)} audit rows checked · {fmt(audit.brokenRows?.length)} broken rows</p>{audit.brokenRows?.map(r=><div key={r.logId}>#{r.logId}: {r.verdict}</div>)}</div>}</>;
 else if(page==='rbac') body=<><p>Your current application role: <strong>{user?.role}</strong></p><Table columns={[["Role",r=>r.name],["Permission summary",r=>r.description]]} rows={s?.roles??[]}/><p>API routes enforce JWT role claims and switch each database connection into its matching PostgreSQL role. Row policies restrict viewer alert visibility and user profile/settings access.</p><h3>Row level security coverage</h3><Table columns={[["Table",r=>r.table],["RLS enabled",r=>r.enabled?'Yes':'No'],["Policies",r=>fmt(r.policyCount)]]} rows={s?.rowLevelSecurity??[]}/></>;
 else if(page==='recovery') body=<><div style={card}><p>WAL level: <b>{s?.walLevel??'Loading…'}</b> · Archive mode: <b>{s?.archiveMode??'Loading…'}</b> · Standby recovery: <b>{s?.inRecovery?'Yes':'No'}</b></p><p>{s?.archiveMode==='on'?'WAL archiving is enabled; archive destination and restore drills still need separate verification.':'PITR is unavailable: PostgreSQL WAL archiving is disabled.'}</p><p>No backup inventory or restore test is registered with this dashboard.</p></div></>;
 else body=<p>{error||'Loading workspace data…'}</p>;
 return <main style={{fontFamily:FONT,color:C.textPrimary}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'start'}}><div><h1 style={{marginBottom:4}}>{meta[0]}</h1><p style={{color:C.textSecondary,marginTop:0}}>{meta[1]}</p></div><button style={btn} onClick={refetch}>↻ Refresh</button></div>{error&&page!=='network-events'&&<p role="alert">Could not load workspace data: {error}</p>}{body}</main>;
}
