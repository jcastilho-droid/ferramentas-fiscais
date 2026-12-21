/*!
 * Ferramentas Fiscais: desenvolvido por Jonathan Castilho (github.com/jcastilho-droid).
 * Quer copiar ou reutilizar este projeto? Peça permissão ao autor antes.
 */
/* Tema claro/escuro: segue o sistema até a pessoa escolher; a escolha fica guardada neste navegador. */
(function(){
  var K='ff.tema',root=document.documentElement;
  function ler(){try{return localStorage.getItem(K)}catch(e){return null}}
  function aplicar(t){root.style.colorScheme=t||'';root.dataset.tema=t||''}
  aplicar(ler());
  function escuro(){var t=ler();return t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches}
  var SOL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var LUA='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  function botao(){
    var nav=document.querySelector('.topnav .navr')||document.querySelector('.topnav .wrap');if(!nav||document.getElementById('temaBtn'))return;
    var b=document.createElement('button');b.type='button';b.id='temaBtn';b.className='temabtn';
    function pintar(){var e=escuro();b.innerHTML=(e?SOL:LUA)+'<span class="sr">'+(e?'Ativar o modo claro':'Ativar o modo noturno')+'</span>';b.setAttribute('aria-pressed',e);b.title=e?'Ativar o modo claro':'Ativar o modo noturno'}
    b.onclick=function(){var t=escuro()?'light':'dark';try{localStorage.setItem(K,t)}catch(e){}aplicar(t);pintar()};
    pintar();nav.appendChild(b);
    try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',pintar)}catch(e){}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',botao);else botao();
})();

/* Menu do topo: nome do portal + botão "Ferramentas" com o painel de todas as ferramentas. */
(function(){
  var S=document.currentScript&&document.currentScript.src||'',ROOT=S.replace(/assets\/visual\.js.*$/,'');
  var I={
    calc:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M16 12v5M8 16h2M12 16h2"/>',
    consultas:'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    lc214:'<path d="M4 5a2 2 0 0 1 2-2h5v18H6a2 2 0 0 1-2-2z"/><path d="M20 5a2 2 0 0 0-2-2h-5v18h5a2 2 0 0 0 2-2z"/>',
    vigia:'<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>',
    danfse:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
    xml:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11M15 9v11"/>',
    cnpj:'<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/>',
    pdf:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 14h6M13 11v6"/>'};
  var T=window.FF_FERRAMENTAS||[
    ['calc','calculadora/','Calculadora CBS/IBS','Nota, Imposto Seletivo, pedágio e Simples','var(--ac-calc)'],
    ['consultas','consultas/','Consultas CBS/IBS','cClassTrib, CST, NCM, NBS e XML','var(--ac-consultas)'],
    ['lc214','lc214/','Consulta LC 214','A lei da reforma por assunto, artigo ou NCM','var(--ac-lc214)'],
    ['danfse','danfse/','Gerador de DANFSe','XML da NFS-e para PDF','var(--ac-danfse)'],
    ['xml','xml-fiscal/','XML Fiscal','NF-e, NFC-e e NFS-e para Excel','var(--ac-xml)'],
    ['cnpj','cnpj/','Busca CNPJ','Fichas de CNPJ em lote','var(--ac-cnpj)'],
    ['pdf','pdf/','Tudo em PDF','Juntar, dividir, converter e OCR','var(--ac-pdf)']];
  var ico=function(k){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+I[k]+'</svg>'};
  function montar(){
    var wrap=document.querySelector('.topnav .wrap');
    if(!wrap||!wrap.querySelector('.brand')||!ROOT||wrap.dataset.menu)return;
    wrap.dataset.menu='1';
    var aqui=location.pathname;
    var itens=T.map(function(t){var href=ROOT+t[1],on=aqui.indexOf('/'+t[1])>=0;
      return '<a class="mi'+(on?' on':'')+'" href="'+href+'" style="--c:'+t[4]+'"'+(on?' aria-current="page"':'')+'><span class="mic">'+ico(t[0])+'</span><span><b>'+t[2]+'</b><small>'+(on?'Você está aqui':t[3])+'</small></span></a>'}).join('');
    var tb=document.getElementById('temaBtn');
    var atual=T.filter(function(t){return aqui.indexOf('/'+t[1])>=0})[0];
    wrap.innerHTML='<a class="brand" href="'+ROOT+'" aria-label="Ferramentas Fiscais: página inicial"><span class="bmark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 14l2 2 4-4"/></svg></span><span class="btxt">Ferramentas Fiscais</span></a>'+
      (atual?'<span class="crumb" aria-hidden="true">'+atual[2]+'</span>':'')+
      '<div class="navr"><div class="menu"><button type="button" class="menubtn" aria-expanded="false" aria-controls="ffmenu"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg>Ferramentas<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>'+
      '<div class="mpanel" id="ffmenu" hidden><div class="mgrid">'+itens+'</div><a class="mall" href="'+ROOT+'">Ver a página inicial →</a></div></div></div>';
    if(tb)wrap.querySelector('.navr').appendChild(tb);
    var btn=wrap.querySelector('.menubtn'),pan=wrap.querySelector('.mpanel');
    function abrir(v){pan.hidden=!v;btn.setAttribute('aria-expanded',v);if(v){var f=pan.querySelector('.mi');f&&f.focus()}}
    btn.addEventListener('click',function(e){e.stopPropagation();abrir(pan.hidden)});
    document.addEventListener('click',function(e){if(!pan.hidden&&!e.target.closest('.menu'))abrir(false)});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!pan.hidden){abrir(false);btn.focus()}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',montar);else montar();
  try{console.log('%cFerramentas Fiscais%c\nDesenvolvido por Jonathan Castilho (github.com/jcastilho-droid).\nQuer copiar ou reutilizar este projeto? Peça permissão ao autor.','font:700 16px sans-serif;color:#1d2bd8','font:13px sans-serif')}catch(e){}
})();
