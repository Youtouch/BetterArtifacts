import sys,socket,ssl,struct,time
sys.path.insert(0,'engines/window')
from review_kit_core import tls
def go(tickets, linger, how):
    ctx, seal = tls.serving()
    if tickets is not None: ctx.num_tickets = tickets
    def pair():
        a,b=socket.socketpair() if how=='unix' else None or tcp()
        return tls.Secure(a,ctx,True), tls.Secure(b,tls.visiting(),False,seal), b
    def tcp():
        l=socket.create_server(("127.0.0.1",0)); c=socket.create_connection(l.getsockname()); s,_=l.accept(); l.close(); return s,c
    def step(x,f,*a):
        try: return getattr(x,f)(*a)
        except BlockingIOError: return None
    s1,c1,_=pair()
    for _ in range(6): step(c1,'recv',10); step(s1,'recv',10)
    assert s1.up and c1.up
    s2,c2,raw=pair()
    step(c2,'recv',10); step(s2,'recv',10); step(c2,'recv',10)  # client is up, server not yet
    assert c2.up and not s2.up,(c2.up,s2.up)
    if linger: c2.sock.setsockopt(socket.SOL_SOCKET,socket.SO_LINGER,struct.pack('ii',1,0))
    c2.close(); time.sleep(.01)
    try: r=step(s2,'recv',10)
    except OSError as e: r=repr(e)[:80]
    try: k=step(s1,'recv',10); k='fine'
    except OSError as e: k='BROKEN '+repr(e)[:90]
    print(how,'tickets',tickets,'reset',linger,'| caller:',r,'| the other line:',k)
for h in ('tcp','unix'):
  for t in (None,0):
    for l in (0,1): go(t,l,h)
