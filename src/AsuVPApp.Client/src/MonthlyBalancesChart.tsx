import { useEffect, useId, useState } from 'react';
import { request } from './api';
import { money } from './contract-finance';

type Point={date:string;balance:number;operational?:boolean};
const date=(value:string)=>value.split('-').reverse().join('.');
export default function MonthlyBalancesChart({companyId,contractId,type,ready}:{companyId:string;contractId:string;type:'client'|'partner'|null;ready:boolean}){
  const [data,setData]=useState<{key:string;points:Point[]}|null>(null);
  const [error,setError]=useState<{key:string;message:string}|null>(null);
  const [focused,setFocused]=useState<Point|null>(null);
  const id=useId();
  const key=companyId+'|'+contractId;
  useEffect(()=>{
    const controller=new AbortController();setData(null);setError(null);setFocused(null);
    if(!ready||!contractId)return;
    const params=new URLSearchParams({companyId});
    if(type)params.set('type',type);else params.set('contractId',contractId);
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'});
    const currentParams=new URLSearchParams(params);
    currentParams.set('before',today.slice(0,7)+'-01');currentParams.set('through',today);
    Promise.all([
      request<Point[]>('/bff/settlements/monthly-balances?'+params,{signal:controller.signal}),
      request<{rublesWithNds:number;movement:{paid:number;accrued:number;fines:number};unbilledWork:number;invoicedWork:number}>('/bff/settlements/opening-balance?'+currentParams,{signal:controller.signal})
    ]).then(([points,current])=>{
        if(points.length>12||points.some(point=>!/^\d{4}-\d{2}-01$/.test(point.date)||!Number.isFinite(point.balance)))throw new Error('Некорректные данные динамики сальдо.');
        const balance=current.rublesWithNds+current.movement.paid-current.movement.accrued-current.movement.fines-current.unbilledWork+current.invoicedWork;
        if(!Number.isFinite(balance))throw new Error('Не удалось получить оперативное сальдо.');
        if(!controller.signal.aborted)setData({key,points:[...points.filter(point=>point.date<=today),{date:today,balance,operational:true}]});
      }).catch(reason=>{if(!controller.signal.aborted)setError({key,message:reason.message});});
    return()=>controller.abort();
  },[companyId,contractId,type,ready,key]);
  const points=data?.key===key?data.points:[];
  const values=points.map(point=>point.balance);
  const minimum=Math.min(0,...values),maximum=Math.max(0,...values);
  const padding=(maximum-minimum||2)*.1;
  const low=minimum-padding,high=maximum+padding;
  const y=(value:number)=>260-(value-low)/(high-low)*220;
  const firstDate=Date.parse(points[0]?.date ?? '1970-01-01');
  const lastDate=Date.parse(points[points.length-1]?.date ?? '1970-01-01');
  const x=(index:number)=>lastDate===firstDate?496:100+(Date.parse(points[index].date)-firstDate)*792/(lastDate-firstDate);
  const unit=Math.max(Math.abs(low),Math.abs(high))>=1000000?1000000:Math.max(Math.abs(low),Math.abs(high))>=1000?1000:1;
  const unitLabel=unit===1000000?'млн ₽':unit===1000?'тыс. ₽':'₽';
  return <section className="cs-block cs-monthly-balances" aria-labelledby={id+'-heading'}>
    <header><h3 id={id+'-heading'}>Динамика сальдо — последние 12 месяцев</h3></header>
    <div className="cs-body">
      <div className="cs-monthly-legend"><i/>Сальдо на начало периода · Последняя точка — оперативное сальдо на текущую дату</div>
      {error?.key===key?<p role="alert">{error.message}</p>:!points.length?<p className="cs-note" role="status">{data?.key===key?'В выбранном диапазоне нет месяцев действия договора.':ready&&contractId?'Загрузка динамики сальдо…':'Выберите договор для просмотра динамики сальдо.'}</p>:<>
        <p className="cs-note cs-monthly-value" aria-live="polite">{focused?date(focused.date)+': '+money(focused.balance,true):date(points[0].date)+' — '+date(points[points.length-1].date)+' · Рубли, с НДС'}</p>
        <div className="cs-chart"><svg viewBox="0 0 930 320" role="img" aria-labelledby={id+'-title '+id+'-description'}>
          <defs><linearGradient id={id+'-balance-color'} gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="260">
            <stop offset={(y(0)-40)/220} stopColor="#438458"/>
            <stop offset={(y(0)-40)/220} stopColor="#ef6169"/>
          </linearGradient></defs>
          <title id={id+'-title'}>Сальдо на начало периода за последние 12 месяцев</title>
          <desc id={id+'-description'}>Сальдо на первое число каждого месяца: платежи минус акты и штрафы за всю предшествующую историю. Отрицательные значения ниже нуля. {points.map(point=>date(point.date)+': '+money(point.balance,true)).join('; ')}</desc>
          <text x="84" y="20" textAnchor="end">{unitLabel}</text>
          {[0,1,2,3,4].map(index=>{const value=low+(high-low)*index/4;return <g key={index}><line x1="100" x2="892" y1={y(value)} y2={y(value)} stroke="#e4edf1"/>{Math.abs(y(value)-y(0))>14 && <text x="84" y={y(value)+4} textAnchor="end">{(value/unit).toLocaleString('ru-RU',{maximumFractionDigits:2})}</text>}</g>;})}
          <line x1="100" x2="892" y1={y(0)} y2={y(0)} stroke="#455259" strokeWidth="2"/>
          <text x="84" y={y(0)+4} textAnchor="end" className="cs-zero-label">0</text>
          <polyline fill="none" stroke={'url(#'+id+'-balance-color)'} strokeWidth="2.5" points={points.map((point,index)=>x(index)+','+y(point.balance)).join(' ')}/>
          {points.map((point,index)=><g key={point.date+'-'+index}>
            <circle cx={x(index)} cy={y(point.balance)} r={point.operational?7:5} fill={point.balance<0?'#ef6169':'#438458'} stroke="white" strokeWidth="1.5" tabIndex={0} aria-label={(point.operational?'Оперативное сальдо на ':'')+date(point.date)+': '+money(point.balance,true)} onMouseEnter={()=>setFocused(point)} onMouseLeave={()=>setFocused(null)} onFocus={()=>setFocused(point)} onBlur={()=>setFocused(null)}><title>{point.operational?'Оперативное сальдо на ':''}{date(point.date)}: {money(point.balance,true)}</title></circle>
            <text x={x(index)} y={point.operational?310:291} textAnchor="middle">{date(point.date)}{point.operational?' · сегодня':''}</text>
          </g>)}
        </svg></div>
        <div className="cs-chart"><svg viewBox="0 0 930 150" role="img" aria-labelledby={id+'-steps-title'}>
          <title id={id+'-steps-title'}>Ступенчатая диаграмма сальдо по тем же датам</title>
          <line x1="100" x2="892" y1={20+(y(0)-40)*80/220} y2={20+(y(0)-40)*80/220} stroke="#e4edf1" strokeDasharray="3 4"/>
          {points.map((point,index)=>{
            const width=792/points.length;
            const left=100+index*width;
            const top=20+(y(point.balance)-40)*80/220;
            const label=(point.operational?'Оперативное сальдо на ':'')+date(point.date)+': '+money(point.balance,true);
            return <g key={point.date+'-step-'+index}>
              <rect x={left} y={top-3} width={width} height="6" fill={point.balance<0?'#ff525d':'#8dd8ee'} tabIndex={0} aria-label={label} onMouseEnter={()=>setFocused(point)} onMouseLeave={()=>setFocused(null)} onFocus={()=>setFocused(point)} onBlur={()=>setFocused(null)}><title>{label}</title></rect>
              {(point.operational||focused===point)&&<rect x={left-2} y={top-7} width={width+4} height="14" fill="none" stroke="#455259" strokeWidth="4" rx="1" pointerEvents="none"/>}
              <text x={left+width/2} y="125" textAnchor="middle">{date(point.date)}</text>
              {point.operational&&<text x={left+width/2} y="141" textAnchor="middle">сегодня</text>}
            </g>;
          })}
        </svg></div>
      </>}
    </div>
  </section>;
}
