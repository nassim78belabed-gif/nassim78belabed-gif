/* Écran de gauche de la chambre 3D : mon bureau d'ordinateur, avec l'iPod, les ultrasons et le tir à l'arc.
   Tout est dessiné ici, sans image. fn(g, w, h, s) : w = 512, h = 290, s en secondes. */
(function(){
var F='"Barlow Semi Condensed", Arial, sans-serif';
function txt(g,s,x,y,px,c,al,w){g.font=(w||600)+' '+px+'px '+F;g.fillStyle=c;g.textAlign=al||'left';g.fillText(s,x,y);g.textAlign='left';}
function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();}
function ease(k){k=Math.max(0,Math.min(1,k));return 1-Math.pow(1-k,3);}
function cible(g,x,y,R){['#f2f2ee','#1a1a1c','#2f7fd0','#d8392f','#f3c330'].forEach(function(c,i){g.fillStyle=c;g.beginPath();g.arc(x,y,R*(1-i*0.2),0,7);g.fill();g.strokeStyle=i===1?'#666':'rgba(0,0,0,.45)';g.lineWidth=0.8;g.beginPath();g.arc(x,y,R*(0.9-i*0.2),0,7);g.stroke();});}
// mes albums sur l'iPod : vrais titres, pochettes redessinées (dessins originaux, carré de 100 centré sur 0)
var ALBUMS=[
  ['OK Computer','Radiohead','#0a0f1e',function(g){                               // des routes qui se croisent
    g.lineCap='round';[['#e8eef8',9],['#0a0f1e',5.5]].forEach(function(c){g.strokeStyle=c[0];g.lineWidth=c[1];g.beginPath();g.moveTo(-60,34);g.bezierCurveTo(-20,30,0,-8,60,-20);g.stroke();g.beginPath();g.moveTo(-58,-4);g.bezierCurveTo(-10,2,10,20,30,60);g.stroke();});
    [['#39d0ff',9],['#0a0f1e',5.5]].forEach(function(c){g.strokeStyle=c[0];g.lineWidth=c[1];g.beginPath();g.moveTo(-34,60);g.bezierCurveTo(-30,0,34,28,60,12);g.stroke();});
    g.strokeStyle='#39d0ff';g.lineWidth=1.2;g.setLineDash([4,4]);g.beginPath();g.moveTo(-60,34);g.bezierCurveTo(-20,30,0,-8,60,-20);g.stroke();g.setLineDash([]);
    g.fillStyle='#7c8aa6';[-38,-29,-20,-11].forEach(function(x,i){g.fillRect(x,-40+i%2*5,5,24-i%2*5);});}],
  ['Currents','Tame Impala','#1a0b2e',function(g){                                // des lignes qui se déforment autour d'une bille
    for(var i=0;i<17;i++){g.strokeStyle=i%2?'#ff4fd8':'#a88bc8';g.lineWidth=2.6;g.beginPath();for(var x=-52;x<=52;x+=3){var y=-52+i*6.5,d=Math.exp(-(x-6)*(x-6)/420-(y-2)*(y-2)/900),w=x<6?0:Math.sin((x-6)*.16+i*.5)*Math.min(7,(x-6)*.16);g.lineTo(x,y+(y<2?-1:1)*d*13+w);}g.stroke();}
    g.fillStyle='#f6e9ff';g.beginPath();g.arc(6,2,11,0,7);g.fill();g.fillStyle='#ff4fd8';g.beginPath();g.arc(9,5,7.5,0,7);g.fill();}],
  ['From Zero','Linkin Park','#111111',function(g){                               // un grand zéro
    g.save();g.rotate(.18);g.strokeStyle='#ff7a00';g.lineWidth=13;g.beginPath();g.ellipse(0,0,23,34,0,0,7);g.stroke();g.strokeStyle='#ffb066';g.lineWidth=2;g.beginPath();g.ellipse(-1,-1,27,38,0,2.6,5);g.stroke();g.restore();
    g.fillStyle='#ff7a00';[[-40,-30,3],[-36,24,2],[38,-34,2.4],[41,18,3.2],[33,36,1.8],[-43,-4,1.6]].forEach(function(p){g.beginPath();g.arc(p[0],p[1],p[2],0,7);g.fill();});}],
  ['Loser','Tame Impala','#0e2a22',function(g){                                   // un écran de tracker
    g.fillStyle='#163d31';g.fillRect(-42,-42,84,84);['#8dffb0','#ffd45c','#7fd4ff','#ff8fa8'].forEach(function(c,k){for(var r=0;r<9;r++){g.fillStyle=(r*5+k*3)%4===0||(r+k)%3===0?c:'rgba(200,255,220,.22)';g.fillRect(-37+k*19.5,-37+r*8.6,15,4.4);}});
    g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-42,-4.8,84,8);}]
];
function coverflow(g,w,h,s){
  g.fillStyle='#0b0e15';g.fillRect(0,0,w,h);txt(g,'Cover Flow',18,24,16,'#c9d2de');g.fillStyle='#53d28a';rr(g,w-44,12,24,11,2);g.fill();
  var N=ALBUMS.length,t=s/3.2,b=Math.floor(t),p=b+ease((t-b-.68)/.32);
  function dess(i,q){i=((i%N)+N)%N;g.fillStyle=ALBUMS[i][2];g.fillRect(-q/2,-q/2,q,q);g.save();g.beginPath();g.rect(-q/2,-q/2,q,q);g.clip();g.scale(q/100,q/100);ALBUMS[i][3](g);g.restore();g.strokeStyle="rgba(255,255,255,.28)";g.lineWidth=1.2;g.strokeRect(-q/2,-q/2,q,q);}
  [-3,3,-2,2,-1,1,0].map(function(o){return Math.round(p)+o;}).sort(function(a,c){return Math.abs(c-p)-Math.abs(a-p);}).forEach(function(i){var d=i-p,m=Math.max(-1,Math.min(1,d)),x=w/2+m*118+(d-m)*52,q=126-Math.abs(m)*22;
    g.save();g.translate(x,118);g.transform(1-Math.abs(m)*.45,m*.13,0,1,0,0);dess(i,q);g.fillStyle='rgba(11,14,21,'+(Math.abs(m)*.4)+')';g.fillRect(-q/2,-q/2,q,q);g.translate(0,q+3);g.scale(1,-1);g.globalAlpha=.16;dess(i,q);g.restore();});
  g.fillStyle='#0b0e15';g.fillRect(0,216,w,80);var i=((Math.round(p)%N)+N)%N;txt(g,ALBUMS[i][0],w/2,232,21,'#fff','center');txt(g,ALBUMS[i][1],w/2,251,16,'#c9d2de','center');
  var k=(s*.03)%1;g.fillStyle='#2a3446';rr(g,90,264,332,6,3);g.fill();g.fillStyle='#7aa2ff';rr(g,90,264,Math.max(6,332*k),6,3);g.fill();var se=Math.floor(k*222);txt(g,Math.floor(se/60)+':'+('0'+se%60).slice(-2),80,271,13,'#c9d2de','right');txt(g,'3:42',432,271,13,'#c9d2de');
}
function mesure(n){return 92+55*Math.sin(n*.33)+22*Math.sin(n*.9+1);}
function ultrasons(g,w,h,s){
  g.fillStyle='#f4f6f9';g.fillRect(0,0,w,h);g.fillStyle='#dde3ea';g.fillRect(0,0,w,24);['#e0655a','#e7b84a','#5cb874'].forEach(function(c,i){g.fillStyle=c;g.beginPath();g.arc(14+i*14,12,4,0,7);g.fill();});g.fillStyle='#fff';rr(g,64,5,w-84,14,7);g.fill();txt(g,'raspberrypi / distance (démo)',76,16,11,'#5b6675');
  var n=Math.floor(s),v=[];for(var i=19;i>=0;i--)v.push(mesure(n-i));var e=ease((s-n)/.4),cur=mesure(n-1)+(v[19]-mesure(n-1))*e;
  txt(g,'Distance mesurée',20,50,15,'#46525f');txt(g,cur.toFixed(1).replace('.',','),20,100,54,'#1d4ed8');g.font='600 54px '+F;var lw=g.measureText(cur.toFixed(1).replace('.',',')).width;txt(g,'cm',28+lw,100,24,'#1d4ed8');
  // capteur, onde et obstacle
  var x0=226,x1=x0+40+cur*1.05;g.fillStyle='#2f7fd0';rr(g,x0-14,64,16,38,3);g.fill();g.fillStyle='#c9cfd6';[74,92].forEach(function(y){g.beginPath();g.arc(x0+3,y,6,0,7);g.fill();});g.lineWidth=2;for(i=0;i<4;i++){var k=(s*.8+i/4)%1;g.strokeStyle='rgba(29,78,216,'+(1-k)*.7+')';g.beginPath();g.arc(x0+4,83,6+k*(x1-x0-10),-.32,.32);g.stroke();}g.fillStyle='#8a5a33';g.fillRect(x1,56,10,54);
  // 20 dernières valeurs
  g.fillStyle='#fff';rr(g,20,122,330,150,8);g.fill();g.strokeStyle='#dde3ea';g.lineWidth=1;g.stroke();txt(g,'20 dernières mesures',34,142,13,'#46525f');for(i=0;i<4;i++){g.beginPath();g.moveTo(34,164+i*31);g.lineTo(336,164+i*31);g.stroke();}
  g.strokeStyle='#1d4ed8';g.lineWidth=2.6;g.lineJoin='round';g.beginPath();v.forEach(function(q,i){g.lineTo(36+i*15.6,262-q*.58);});g.stroke();g.fillStyle='#1d4ed8';g.beginPath();g.arc(36+19*15.6,262-v[19]*.58,4.5,0,7);g.fill();
  var mi=Math.min.apply(0,v),ma=Math.max.apply(0,v),mo=v.reduce(function(a,b){return a+b;})/20;[['Minimum',mi],['Maximum',ma],['Moyenne',mo]].forEach(function(q,i){var y=122+i*52;g.fillStyle='#fff';rr(g,364,y,128,46,8);g.fill();g.strokeStyle='#dde3ea';g.lineWidth=1;g.stroke();txt(g,q[0],376,y+18,12,'#46525f');txt(g,q[1].toFixed(1).replace('.',',')+' cm',376,y+37,18,'#16202e');});
}
function tir(g,w,h,s){
  g.fillStyle='#17311f';g.fillRect(0,0,w,h);var a=g.createLinearGradient(0,0,0,h);a.addColorStop(0,'#8fc3e6');a.addColorStop(.55,'#d8ecf4');a.addColorStop(.56,'#5d9a4c');a.addColorStop(1,'#3f7a36');g.fillStyle=a;g.fillRect(0,0,w,h);
  var X=165,Y=146,R=112;g.strokeStyle='#6d4a2b';g.lineWidth=8;g.beginPath();g.moveTo(X-60,60);g.lineTo(X-96,282);g.moveTo(X+60,60);g.lineTo(X+96,282);g.stroke();cible(g,X,Y,R);
  var fl=[[.05,-.06],[-.13,.08],[.02,.12],[.24,-.1],[-.06,-.03],[.09,.05]],c=s,tot=0;
  fl.forEach(function(p,i){var k=(c-.8-i*1.1)/.35;if(k<=0)return;var e=Math.min(1,k),x=X+p[0]*R,y=Y+p[1]*R,fx=x+(1-e)*330,fy=y+(1-e)*130;
    var tr=k<2.6&&k>1?Math.sin(k*22)*(2.6-k)*2.5:0;g.strokeStyle='#23262b';g.lineWidth=3;g.beginPath();g.moveTo(fx,fy);g.lineTo(fx+44,fy+17+tr);g.stroke();g.strokeStyle='#e4458f';g.lineWidth=6;g.beginPath();g.moveTo(fx+32,fy+12+tr*.7);g.lineTo(fx+44,fy+17+tr);g.stroke();if(k>=1)tot++;});
  g.fillStyle='rgba(18,24,34,.92)';rr(g,318,50,176,190,10);g.fill();txt(g,"Tir à l'arc",336,82,24,'#fff');
  txt(g,'Champion',336,126,26,'#fca5a5');txt(g,'des Yvelines',336,150,20,'#fff');txt(g,'Beursault U21, 2026',336,172,16,'#c9d2de');
  for(var i=0;i<6;i++){g.fillStyle=i<tot?'#f3c330':'#2a3446';g.beginPath();g.arc(344+i*24,208,8,0,7);g.fill();}
}
function tresse(g,x0,sens,s){                                                   // une longue tresse bleue (dessin original)
  function pt(i){return [x0+sens*(i*1.6+7*Math.sin(i*.38+s*.8)),-8+i*15.5];}
  for(var i=0;i<16;i++){var p=pt(i),q=pt(i+1),a=Math.atan2(q[1]-p[1],q[0]-p[0])-Math.PI/2,r=1-i*.028;
    g.save();g.translate(p[0],p[1]);g.rotate(a);[1,-1].forEach(function(c){if((i%2?1:-1)===c)c=-c;g.save();g.translate(c*7*r,0);g.rotate(c*.62);g.fillStyle=c>0?'#35c1e6':'#1f97c6';g.strokeStyle='#123a78';g.lineWidth=2;g.beginPath();g.ellipse(0,0,8.5*r,16*r,0,0,7);g.fill();g.stroke();g.strokeStyle='rgba(190,245,255,.55)';g.lineWidth=1.4;g.beginPath();g.moveTo(-2*r,-10*r);g.quadraticCurveTo(2*r,0,-1*r,9*r);g.stroke();g.restore();});g.restore();}
  var f=pt(16);g.fillStyle='#ff5aa8';rr(g,f[0]-8,f[1]-6,16,9,3);g.fill();g.fillStyle='#35c1e6';g.beginPath();g.moveTo(f[0]-8,f[1]+3);g.lineTo(f[0]+8,f[1]+3);g.lineTo(f[0]+2,f[1]+22);g.closePath();g.fill();
}
var FEN=[['iPod OK Computer Edition',function(g,s,c){coverflow(g,512,290,s);}],['Mesure par ultrasons',function(g,s,c){ultrasons(g,512,290,s);}],["Tir à l'arc",function(g,s,c){tir(g,512,290,c);}]];
// mon bureau d'ordinateur : une fenêtre s'ouvre toutes les 9 secondes, chacune montre un de mes projets ou le tir à l'arc
window.BUREAU3D=function(g,w,h,s){
  g.textBaseline='alphabetic';g.textAlign='left';g.lineCap='butt';
  g.fillStyle='#17243f';g.fillRect(0,0,w,h);
  tresse(g,150,-1,s);tresse(g,452,1,s+2);
  var D=9,c=s%D,n=Math.floor(s/D)%3,k=c<.35?ease(c/.35):c>D-.35?1-ease((c-D+.35)/.35):1,W=384,H=20+217;
  if(k>.02){g.save();g.translate(22+W/2,14+H/2);g.scale(.9+.1*k,.9+.1*k);g.globalAlpha=k;g.translate(-W/2,-H/2);
    g.fillStyle='rgba(0,0,0,.35)';rr(g,4,6,W,H,7);g.fill();g.fillStyle='#161b26';rr(g,0,0,W,H,7);g.fill();txt(g,FEN[n][0],10,15,13,'#e9edf3');txt(g,'×',W-9,15,16,'#e9edf3','right');
    g.save();g.beginPath();g.rect(0,20,W,H-20);g.clip();g.translate(0,20);g.scale(.75,.75);FEN[n][1](g,s,c);g.restore();g.restore();}
  g.fillStyle='#0e1628';g.fillRect(0,h-25,w,25);
  ['#4aa8ff','#e9edf3','#f4b63f','#7aa2ff','#3ecf8e','#e4458f'].forEach(function(q,i){g.fillStyle=q;rr(g,190+i*23,h-19,13,13,3);g.fill();if(i===n+3&&k>.5)g.fillRect(193+i*23,h-3.5,7,2);});
  var d=new Date();txt(g,('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2),w-12,h-8,14,'#fff','right');
};
})();
