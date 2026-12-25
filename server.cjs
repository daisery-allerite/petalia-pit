const {DatabaseSync}=require('node:sqlite'),crypto=require('node:crypto'),fs=require('node:fs'),http=require('node:http')
const db=new DatabaseSync(process.env.PETALIA_DB||__dirname+'/petalia.db')
db.exec(`CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY, salt TEXT, hash TEXT, role TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS owner ON users(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,email TEXT,details TEXT,status TEXT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,name TEXT,price INTEGER,available INTEGER)`)
const sessions=new Map(),token=()=>crypto.randomBytes(32).toString('hex'),run=(s,...a)=>db.prepare(s).run(...a),get=(s,...a)=>db.prepare(s).get(...a)
const live=process.env.PETALIA_DOCKER,port=+(process.env.PORT||process.env.PETALIA_PORT||3217)
const url='http://127.0.0.1:'+port,host='127.0.0.1:'+port
const prices=[850,750,950,1100,900,650,1250,1200,800,1350,1000,1500]
const catalog=["Classic Red Rose Bouquet","Sunshine Sunflower Bouquet","Pink Lily Bouquet","Pastel Tulip Bouquet","Sweet Carnation Bouquet","Baby's Breath Bouquet","Blue Hydrangea Bouquet","Sweetheart Mixed Bouquet","Gerbera Bouquet","Orchid Bouquet","Pure White Rose Bouquet","Peony Bouquet"]
if(!get('PRAGMA user_version').user_version){
db.exec('BEGIN')
catalog.forEach((name,i)=>run('UPDATE products SET name=? WHERE id=?',name,i))
db.exec('PRAGMA user_version=1; COMMIT')
}
catalog.forEach((n,i)=>run('INSERT OR IGNORE INTO products VALUES(?,?,?,1)',i,n,prices[i]))
const needsOwner=()=>!get("SELECT email FROM users WHERE role='admin'")
const code=token().slice(0,12)
const server=http.createServer(async(req,res)=>{
const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
try{
if(!live&&req.headers.host!==host)return send({},403)
if(req.method==='GET'&&/^\/photos\/(?:[0-9]|1[01])\.png$/.test(req.url)){res.setHeader('Content-Type','image/png');return res.end(fs.readFileSync(__dirname+req.url))}
if(req.url==='/'&&req.method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync(__dirname+'/Petalia.html'))}
if(req.method!=='POST'||!(live?['http://'+req.headers.host,'https://'+req.headers.host]:[url]).includes(req.headers.origin)||req.headers['content-type']!=='application/json')return send({},403)
let raw=''
for await(const chunk of req.setEncoding('utf8')){raw+=chunk;if(raw.length>8192)throw Error()}
const a=JSON.parse(raw),id=req.headers.cookie?.match(/(?:^|; )petalia=([a-f0-9]+)/)?.[1],session=sessions.get(id)
let user=session?.expires>Date.now()?session.user:null
const fail=error=>send({error},400)
if(req.url==='/login'||req.url==='/signup'){
const email=String(a.email).trim().toLowerCase(),role=a.role
if(!/^\S+@\S+\.\S+$/.test(email)||email.length>150||!['customer','admin'].includes(role)||typeof a.password!=='string'||a.password.length<8||a.password.length>128)return fail('Use a valid email and an 8–128 character password.')
const row=get('SELECT * FROM users WHERE email=?',email),salt=row?.salt||token(),hash=crypto.scryptSync(a.password,salt,64)
if(req.url==='/signup'){
if(role==='admin'&&(!needsOwner()||a.code!==code))return fail('Check the setup code in the server window.')
if(row)return fail('Email already registered.')
run('INSERT INTO users VALUES(?,?,?,?)',email,salt,hash.toString('hex'),role)
}else if(!row||row.role!==role||!crypto.timingSafeEqual(hash,Buffer.from(row.hash,'hex')))return fail('Check your login page, email and password.')
const sid=token();sessions.delete(id);user={role,email};sessions.set(sid,{user,expires:Date.now()+28800000})
res.setHeader('Set-Cookie','petalia='+sid+'; Path=/; HttpOnly; SameSite=Strict'+(req.headers.origin.startsWith('https:')?'; Secure':''))
}else if(req.url==='/logout'){sessions.delete(id);user=null}
else if(req.url!=='/state'){
if(!user)return fail('Please reload and log in.')
if(req.url==='/order'&&user.role==='customer'){
const p=get('SELECT * FROM products WHERE available=1 AND id=?',a.k)
if(!p||!Number.isInteger(a.qty)||a.qty<1||a.qty>99||!/^09\d{9}$/.test(a.phone)||!a.customer.trim()||a.customer.length>80||a.note.length>240||!['9 AM','11 AM','1 PM','3 PM','5 PM'].includes(a.slot)||!/^\d{4}-\d\d-\d\d$/.test(a.pickup)||!(new Date(a.pickup+'T00:00')>new Date()))return fail('Check your pickup details and bouquet availability.')
if(p.price!==a.price)return fail('Price changed. Reload to see the new price.')
run('INSERT INTO orders(email,details,status) VALUES(?,?,?)',user.email,[p.name+' × '+a.qty+' · ₱'+p.price*a.qty,a.pickup+' at '+a.slot,a.customer,a.phone,a.note].join('\n'),'Pending')
}else if(user.role==='admin'&&req.url==='/status'&&['Pending','Confirmed','Ready','Completed','Cancelled'].includes(a.status))run('UPDATE orders SET status=? WHERE id=?',a.status,a.id)
else if(user.role==='admin'&&req.url==='/product'&&Number.isInteger(a.price)&&a.price>0&&a.price<=999999&&a.name.trim()&&a.name.length<=45)run('UPDATE products SET name=?,price=?,available=? WHERE id=?',a.name.trim(),a.price,+!!a.available,a.id)
else return fail('Invalid request.')
}
send({user,setup:needsOwner(),products:user?db.prepare('SELECT * FROM products ORDER BY id').all():[],orders:!user?[]:db.prepare('SELECT * FROM orders WHERE email=? OR ?=1 ORDER BY id DESC').all(user.email,+(user.role==='admin'))})
}catch{send({error:'Unable to process request.'},400)}
})
server.listen(port,live?'0.0.0.0':'127.0.0.1',()=>{
console.log(live?'Petalia is running on container port '+port:url+'   Keep this window open.')
if(needsOwner())console.log('First admin setup code: '+code)
if(!live&&!process.env.PETALIA_PORT)require('child_process').exec('start "" '+url)
})
