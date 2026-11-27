import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isPublicSupplierAddress } from '../src/features/marketplace/supplier-network.mjs'

describe('Supplier network egress protections', () => {
  it('blocks local, private, link-local, shared and documentation IPv4', () => {
    for (const ip of ['127.0.0.1','10.1.2.3','172.16.0.1','192.168.1.5','169.254.169.254',
      '100.64.0.1','0.0.0.0','192.0.2.7','203.0.113.1','255.255.255.255'])
      assert.equal(isPublicSupplierAddress(ip),false,ip)
  })
  it('blocks local IPv6 and mapped internal addresses', () => {
    for (const ip of ['::','::1','fc00::1234','fe80::1','::ffff:127.0.0.1','2001:db8::1'])
      assert.equal(isPublicSupplierAddress(ip),false,ip)
  })
  it('permits externally routable IP address examples', () => {
    assert.equal(isPublicSupplierAddress('1.1.1.1'),true)
    assert.equal(isPublicSupplierAddress('2606:4700:4700::1111'),true)
  })
})
