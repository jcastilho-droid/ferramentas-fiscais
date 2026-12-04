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
    var nav=document.querySelector('.topnav .wrap');if(!nav||document.getElementById('temaBtn'))return;
    var b=document.createElement('button');b.type='button';b.id='temaBtn';b.className='temabtn';
    function pintar(){var e=escuro();b.innerHTML=(e?SOL:LUA)+'<span>'+(e?'Modo claro':'Modo noturno')+'</span>';b.setAttribute('aria-pressed',e);b.title=e?'Ativar o modo claro':'Ativar o modo noturno'}
    b.onclick=function(){var t=escuro()?'light':'dark';try{localStorage.setItem(K,t)}catch(e){}aplicar(t);pintar()};
    pintar();nav.appendChild(b);
    try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',pintar)}catch(e){}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',botao);else botao();
})();
