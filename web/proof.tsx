import {useEffect,useState} from 'react';
import {api,type Case} from './api';
export function Proof(){
  const [rows,set]=useState<Case[]>(),[error,fail]=useState('');
  useEffect(()=>{api<Case[]>('/tickets').then(set).catch(e=>fail(e.message));},[]);
  if(error)return <p role="alert">{error}</p>;
  if(!rows)return <p>Loading measurements…</p>;
  return <article><h2>Resolution activity</h2><p>{rows.filter(t=>t.status==='resolved').length} resolved tickets</p></article>;
}
