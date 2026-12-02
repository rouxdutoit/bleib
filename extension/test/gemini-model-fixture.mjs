// The observed Lexical contract: internal selection/state settle asynchronously; native execCommand edits are not its
// model, while plain-text paste and selected deletion are. Keep all data synthetic and never implement Send here.
export function geminiModelScript(extra = '') {
  return `<script>(()=>{
const editor=document.querySelector('#current');let model='',selected={start:0,end:0},announced;
window.geminiInputs=[];window.geminiPastes=[];
function render(text){model=text;editor.replaceChildren(...text.split('\\n').map(line=>{
 const p=document.createElement('p');if(line){const span=document.createElement('span');span.dataset.lexicalText='true';span.textContent=line;p.append(span);}else p.append(document.createElement('br'));return p;
}));}
function offset(node,position){const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);let cursor=0;
 for(let text=walker.nextNode();text;text=walker.nextNode()){const at=model.indexOf(text.textContent,cursor);if(at<0)return;if(text===node)return at+position;cursor=at+text.textContent.length;}
 if(node===editor)return position===0?0:model.length;
}
document.addEventListener('selectionchange',()=>{const s=getSelection();if(!s.rangeCount)return;const r=s.getRangeAt(0);
 const start=offset(r.startContainer,r.startOffset),end=offset(r.endContainer,r.endOffset);if(start!==undefined&&end!==undefined)selected={start,end};});
function commit(text){const before=model,{start,end}=selected;setTimeout(()=>{render(before.slice(0,start)+text+before.slice(end));},window.geminiDelay??5);}
editor.addEventListener('input',event=>{window.geminiInputs.push(editor.textContent.length);
 if(event.isTrusted&&event.inputType===announced)model=[...editor.children].map(p=>p.textContent).join('\\n');
 else {const before=model;setTimeout(()=>render(before),0);}
 announced=undefined;
});
editor.addEventListener('beforeinput',event=>{
 announced=event.isTrusted?event.inputType:undefined;
 if(event.inputType==='deleteContentBackward'&&!event.isTrusted){event.preventDefault();commit('');return;}
 if(!editor.textContent&&event.inputType==='insertText'&&event.isTrusted){event.preventDefault();window.geminiFirst={trusted:true,payloadLength:event.data.length};
  render(event.data+${JSON.stringify(extra)});const r=document.createRange();r.selectNodeContents(editor);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);}
});
editor.addEventListener('paste',event=>{event.preventDefault();const text=event.clipboardData?.getData('text/plain')??'';
 window.geminiPastes.push({plain:text,types:[...event.clipboardData.types],selection:{...selected}});commit(text);
});
})();</script>`;
}
