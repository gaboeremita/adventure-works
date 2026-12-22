import os
D=os.path.dirname(os.path.abspath(__file__))
INK,BLUE="#18212C","#1F7BFF"; LIGHT,BLUE_D="#FFFFFF","#5AA2FF"
G={"A":(60,"M0 70L30 0L60 70M9.4 48H50.6"),"D":(57,"M0 0H22A35 35 0 0 1 22 70H0Z"),"V":(60,"M0 0L30 70L60 0"),"E":(40,"M40 0H0V70H40M0 35H35"),
"N":(52,"M0 70V0L52 70V0"),"T":(50,"M0 0H50M25 0V70"),"U":(52,"M0 0V44A26 26 0 0 0 52 44V0"),"R":(46,"M0 70V0H26A19.5 19.5 0 0 1 26 39H0M24 39L46 70"),
"W":(88,"M0 0L22 70L44 10L66 70L88 0"),"O":(70,"M0 35A35 35 0 1 1 70 35A35 35 0 1 1 0 35Z"),"K":(48,"M0 0V70M46 0L0 42M17 26.5L48 70"),
"S":(44,"M42 13C38 4 31 0 22 0C10 0 2 7 2 17.5C2 29 12 32.500 22 35C34 38 44 41 44 52.500C44 63 34 70 22 70C11 70 3 65 0 56")}
KERN={"AD":-3,"DV":-9,"VE":-6,"NT":-2,"TU":-2,"WO":-6,"RK":-2}
def word(t,track=24):
    x=0;out=[]
    for i,c in enumerate(t):
        out.append(f'<path transform="translate({x:g} 0)" d="{G[c][1]}"/>'); x+=G[c][0]
        if i<len(t)-1: x+=track+KERN.get(t[i:i+2],0)
    return "".join(out),x
def text(ink,blue):
    a,w=word("ADVENTURE"); b,n=word("WORKS")
    return f'<g fill="none" stroke="{ink}" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">{a}<g transform="translate(0 104)">{b}<path d="M{n+34:g} 35H{w:g}" stroke="{blue}"/></g></g>',w
def wheel(ink,blue): # A and W share a stroke, inside a wheel
    return f'''<g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="12"><circle cx="90" cy="90" r="82" stroke="{ink}"/><path d="M85 118L100 80L115 118L140 62" stroke="{ink}"/><path d="M39 118L62 62L85 118M47 99H77" stroke="{blue}"/></g>''',(180,180)
def svg(w,h,body,title): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" role="img" aria-label="{title}"><title>{title}</title>{body}</svg>\n'
def logo(f,ink,blue):
    m,(w,h)=f(ink,blue); t,tw=text(ink,blue); y=(max(h,186)-h)/2; ty=(max(h,186)-174)/2
    return f'<g transform="translate(4 {y+2:g})">{m}</g><g transform="translate({w+52} {ty+2:g})">{t}</g>',w+tw+62,max(h,186)+4
def wordmark(ink,blue):
    t,w=text(ink,blue)
    return f'<g transform="translate(6 6)">{t}</g>',w+12,186
for suf,ink,blue in(("",INK,BLUE),("-dark-background",LIGHT,BLUE_D)):
    icon,(iw,ih)=wheel(ink,blue)
    for kind,(body,w,h) in(("",logo(wheel,ink,blue)),("-icon",(icon,iw,ih)),("-wordmark",wordmark(ink,blue))):
        open(f"{D}/adventure-works{kind}{suf}.svg","w").write(svg(w,h,body,"Adventure Works"))
