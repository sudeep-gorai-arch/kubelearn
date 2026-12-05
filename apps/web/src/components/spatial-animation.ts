/** No timers, transforms on hardware, or continuous render loop. Only tiny indicator elements. */
export const indicatorDuration=360;
export const routeDuration=620;
export function animateIndicator(el:HTMLElement):Animation|undefined{
 if(typeof el.animate!=='function'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const color=getComputedStyle(el).backgroundColor;
 return el.animate([{boxShadow:`0 0 0 0 ${color}`},{boxShadow:`0 0 0 3px ${color}`,offset:.3},{boxShadow:'0 0 0 5px transparent'}],{duration:indicatorDuration,easing:'ease-out'});
}
export function animateRoute(el:HTMLElement):Animation|undefined{
 if(typeof el.animate!=='function'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const distance=Math.max(0,(el.parentElement?.clientWidth??0)-el.offsetWidth);
 return el.animate([{transform:'translateX(0px)',opacity:0},{transform:`translateX(${distance*.15}px)`,opacity:1,offset:.15},{transform:`translateX(${distance*.85}px)`,opacity:1,offset:.85},{transform:`translateX(${distance}px)`,opacity:0}],{duration:routeDuration,easing:'linear'});
}
