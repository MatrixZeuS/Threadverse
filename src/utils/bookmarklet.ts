import { MAX_THREAD_CHARS, truncateThreadInput } from './threadParser.ts';

export const ALLOWED_BOOKMARKLET_ORIGINS = new Set<string>([
  'https://www.reddit.com',
  'https://old.reddit.com',
  'https://reddit.com',
]);

export interface BookmarkletImportPayload {
  text: string;
  url: string;
  title: string;
}

export function buildBookmarkletScript(appOrigin: string): string {
  let normalizedOrigin = 'https://threadwise.app';
  try {
    normalizedOrigin = new URL(appOrigin).origin;
  } catch {
    // Keep safe default if origin is invalid
  }

  const targetUrl = `${normalizedOrigin}/app?import=1`;

  // Strictly reads visible DOM only — never reads cookies, tokens, or storage, and never calls any API.
  const fnBody = `
(function(){
  var appOrigin=${JSON.stringify(normalizedOrigin)};
  var targetUrl=${JSON.stringify(targetUrl)};
  var clean=function(s){return String(s||'').replace(/\\r\\n/g,'\\n').replace(/[ \\t]+\\n/g,'\\n').replace(/\\n{3,}/g,'\\n\\n').trim();};
  var title=clean(document.title||'').replace(/\\s*[-:]\\s*Reddit.*$/i,'').slice(0,160);
  var lines=[];
  var shPost=document.querySelector('shreddit-post');
  var shComments=document.querySelectorAll('shreddit-comment');
  if(shPost||shComments.length>0){
    if(shPost){
      var pTitle=clean(shPost.getAttribute('post-title')||(shPost.querySelector('[slot="title"],h1')&&shPost.querySelector('[slot="title"],h1').innerText)||title);
      if(pTitle){title=pTitle;lines.push(pTitle);}
      var sub=clean(shPost.getAttribute('subreddit-prefixed-name')||'');
      var pAuthor=clean(shPost.getAttribute('author')||'');
      if(sub||pAuthor){lines.push([pAuthor?'u/'+pAuthor:'',sub].filter(Boolean).join(' · '));}
      var bodyEl=shPost.querySelector('[slot="text-body"],[data-post-click-location="text-body"],.md');
      var pBody=clean(bodyEl&&bodyEl.innerText);
      if(pBody){lines.push('');lines.push(pBody);}
    }
    if(shComments.length>0){
      lines.push('');
      for(var i=0;i<shComments.length;i++){
        var c=shComments[i];
        var cBodyEl=null;
        var candidates=c.querySelectorAll('[slot="comment"],[id$="-comment-rtjson-content"],.md');
        for(var j=0;j<candidates.length;j++){
          if(candidates[j].closest('shreddit-comment')===c){cBodyEl=candidates[j];break;}
        }
        var cText=clean(cBodyEl&&cBodyEl.innerText).replace(/\\n+/g,' ');
        if(!cText||cText==='[deleted]'||cText==='[removed]')continue;
        var cAuthor=clean(c.getAttribute('author')||'');
        var cScore=c.getAttribute('score');
        var d=parseInt(c.getAttribute('depth')||'0',10)||0;
        var indent='';for(var k=0;k<Math.min(4,Math.max(0,d));k++)indent+='  ';
        var pts=cScore!==null&&cScore!==''?'('+cScore+' pts) ':'';
        var who=cAuthor?'u/'+cAuthor+': ':'';
        lines.push(indent+'- '+pts+who+cText);
      }
    }
  }else{
    var oldPost=document.querySelector('#siteTable .thing,.sitetable .thing');
    var oldComments=document.querySelectorAll('.commentarea .comment,.thing.comment');
    if(oldPost||oldComments.length>0){
      if(oldPost){
        var oTitle=clean(oldPost.querySelector('a.title')&&oldPost.querySelector('a.title').innerText);
        if(oTitle){title=oTitle;lines.push(oTitle);}
        var oBody=clean(oldPost.querySelector('.expando .md,.usertext-body .md')&&oldPost.querySelector('.expando .md,.usertext-body .md').innerText);
        if(oBody){lines.push('');lines.push(oBody);}
      }
      if(oldComments.length>0){
        lines.push('');
        for(var m=0;m<oldComments.length;m++){
          var oc=oldComments[m];
          var oEntry=oc.querySelector(':scope > .entry')||oc;
          var oTextEl=oEntry.querySelector('.usertext-body .md');
          var oText=clean(oTextEl&&oTextEl.innerText).replace(/\\n+/g,' ');
          if(!oText||oText==='[deleted]'||oText==='[removed]')continue;
          var oAuthEl=oEntry.querySelector('.author');
          var oAuth=clean(oAuthEl&&oAuthEl.innerText);
          var oScoreEl=oEntry.querySelector('.score.unvoted,.score');
          var oScoreRaw=clean(oScoreEl&&oScoreEl.innerText);
          var oScoreNum=oScoreRaw.match(/-?\\d+/);
          var od=0,p=oc.parentElement;
          while(p){if(p.classList&&p.classList.contains('comment'))od++;p=p.parentElement;}
          var oIndent='';for(var q=0;q<Math.min(4,od);q++)oIndent+='  ';
          var oPts=oScoreNum?'('+oScoreNum[0]+' pts) ':'';
          var oWho=oAuth?'u/'+oAuth+': ':'';
          lines.push(oIndent+'- '+oPts+oWho+oText);
        }
      }
    }
  }
  var out=clean(lines.join('\\n'));
  if(out.length<80){
    var mainEl=document.querySelector('main,[role="main"],#siteTable')||document.body;
    out=clean(mainEl&&mainEl.innerText);
  }
  out=out.slice(0,${MAX_THREAD_CHARS});
  var w=window.open(targetUrl,'threadwise_import');
  if(!w)return;
  var sent=false;
  var onMsg=function(e){
    if(sent||e.origin!==appOrigin||e.source!==w)return;
    if(e.data!=='ready'&&!(e.data&&e.data.type==='ready'))return;
    sent=true;
    window.removeEventListener('message',onMsg);
    w.postMessage({type:'threadwise-import',text:out,url:location.href,title:title||'Reddit thread'},appOrigin);
  };
  window.addEventListener('message',onMsg);
  setTimeout(function(){window.removeEventListener('message',onMsg);},60000);
})();`.replace(/\n\s*/g, '');

  return fnBody;
}

export function buildBookmarkletHref(appOrigin: string): string {
  return `javascript:${buildBookmarkletScript(appOrigin)}`;
}

export function parseBookmarkletImportEvent(event: {
  origin: string;
  data: unknown;
}): BookmarkletImportPayload | null {
  if (!ALLOWED_BOOKMARKLET_ORIGINS.has(event.origin)) {
    return null;
  }
  if (!event.data || typeof event.data !== 'object') {
    return null;
  }
  const record = event.data as Record<string, unknown>;
  if (record.type !== 'threadwise-import' || typeof record.text !== 'string') {
    return null;
  }

  const { text } = truncateThreadInput(record.text);
  if (!text.trim()) {
    return null;
  }

  const rawTitle =
    typeof record.title === 'string'
      ? record.title.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 160)
      : '';
  const rawUrl = typeof record.url === 'string' ? record.url.trim().slice(0, 1000) : '';

  return {
    text,
    url: rawUrl,
    title: rawTitle || 'Reddit thread',
  };
}
