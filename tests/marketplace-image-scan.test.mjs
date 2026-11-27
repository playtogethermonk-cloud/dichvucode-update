import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { scanMarketOrderImage } from '../src/features/marketplace/attachment-antivirus.mjs'

const png = Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)])
async function withClamd(response, action){
  const server=createServer(socket=>{
    let b=Buffer.alloc(0)
    socket.on('data',chunk=>{
      b=Buffer.concat([b,chunk])
      if(b.length < 13) return
      assert.equal(b.subarray(0,10).toString('binary'),'zINSTREAM\0')
      const payloadLen=b.readUInt32BE(10)
      if(b.length < 14+payloadLen+4) return
      assert.equal(payloadLen,png.length)
      assert.deepEqual(b.subarray(14,14+payloadLen),png)
      if(response!==null){socket.write(response);socket.end()}
    })
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try {await action(server.address().port)} finally {await new Promise(resolve=>server.close(resolve))}
}

describe('Fail-closed ClamAV scanning for chat images',()=>{
  it('accepts an explicitly clean scanner result',async()=>{
    await withClamd('stream: OK\0',async port=>{
      assert.deepEqual(await scanMarketOrderImage(png,{host:'127.0.0.1',port,timeoutMs:1000}),{clean:true})
    })
  })
  it('rejects a positive malware finding',async()=>{
    await withClamd('stream: Eicar-Test-Signature FOUND\0',async port=>{
      await assert.rejects(scanMarketOrderImage(png,{host:'127.0.0.1',port,timeoutMs:1000}),/IMAGE_MALWARE_DETECTED/)
    })
  })
  it('rejects invalid sizes and scanner config',async()=>{
    await assert.rejects(scanMarketOrderImage(Buffer.alloc(7)),/INVALID_IMAGE_SIZE/)
    await assert.rejects(scanMarketOrderImage(png,{port:70000}),/INVALID_CLAMAV_CONFIGURATION/)
  })
  it('does not send potentially unsafe content to MongoDB before AV check',async()=>{
    const {readFileSync}=await import('node:fs')
    const router=readFileSync(new URL('../src/trpc/routers/marketplace-extensions.router.ts',import.meta.url),'utf8')
    assert.match(router,/await scanMarketOrderImage\(Buffer.from\(input.base64, "base64"\)\)/)
    assert.ok(router.indexOf('await scanMarketOrderImage(')<router.indexOf('MarketOrderAttachment.create('))
    assert.match(router,/CLAMAV|máy chủ kiểm tra an toàn|Máy chủ kiểm tra an toàn/)
  })
})

describe('Malware scanner is mandatory, not best-effort', () => {
  it('refuses an AV engine that gives an ambiguous response',async()=>{
    await withClamd('stream: ERROR\\0',async port=>{
      await assert.rejects(scanMarketOrderImage(png,{host:'127.0.0.1',port,timeoutMs:1000}),/CLAMAV_INVALID_RESPONSE|CLAMAV_INCOMPLETE_RESPONSE/)
    })
  })
})
