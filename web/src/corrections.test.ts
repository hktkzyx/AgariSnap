import { expect, it } from 'vitest'
import { Corrections } from './corrections'
import type { Reply } from './recognition'
import type { Face } from './tiles'

const faces: Face[] = ['8p','5s','1z','unknown']
const data: Reply = {
  request_id:'test-1', model_version:'test-v1',
  tiles:faces.map((tile,i) => ({
    box:[i/4,0,(i+1)/4,1], candidates:[{tile,score:.55}], flags:i === 1 ? [] : ['low_confidence'],
  })),
}
const crop = new Blob(['image'])
const review = () => new Corrections(data,crop,'test')

it('只确认存疑牌也生成样本，未核对的牌和无问号的原首选不算确认', () => {
  const r = review()
  r.replace(1,'5s')
  expect(r.finish(faces,0)).toBeUndefined()
  r.replace(0,'8p')
  expect(r.finish(faces,0)?.sample.edits).toEqual([{index:0,kind:'confirm',tile:'8p'}])
  r.replace(0,'7p')
  expect(r.finish(['7p','5s','1z','unknown'],0)?.sample.edits)
    .toEqual([{index:0,kind:'replace',tile:'7p'}])
})

it('已核对的存疑牌转入副露后保留原框反馈，放回后不重新关联', () => {
  const r = review()
  r.replace(0,'8p')
  r.replace(1,'7p')
  r.replace(2,'9p')
  r.remove(2,true)
  r.remove(1,true)
  r.remove(0,true)
  r.insert(1,true)
  r.insert(2,true)
  r.insert(3,true)
  r.replace(1,'6p')
  expect(r.finish(['unknown','6p','8p','9p'],null)?.sample.edits).toEqual([
    {index:0,kind:'confirm',tile:'8p'},
    {index:1,kind:'replace',tile:'7p'},
    {index:2,kind:'replace',tile:'9p'},
  ])
})

it('只保存最终修改与显式确认，原候选和分歧标记不变', () => {
  const r = review()
  expect(r.finish(faces,null)).toBeUndefined()
  r.replace(0,'2p')
  r.replace(0,'7p')
  r.replace(1,'0s')
  r.replace(2,'1z')
  r.replace(3,'7z')
  const sample = r.finish(['7p','0s','1z','7z'],3)!
  expect(sample.image).toBe(crop)
  expect(sample.sample.edits).toEqual([
    {index:0,kind:'replace',tile:'7p'},
    {index:1,kind:'replace',tile:'0s'},
    {index:2,kind:'confirm',tile:'1z'},
    {index:3,kind:'replace',tile:'7z'},
  ])
  expect(sample.sample.tiles[0].candidates[0].tile).toBe('8p')
  expect(sample.sample.tiles[0].flags).toEqual(['low_confidence'])
})

it('前插或删除后仍按原框号关联，待补框的牌只记录位置提示', () => {
  const r = review()
  r.insert(0,false)
  r.insert(0,false)
  r.remove(1,false)
  r.remove(3,false)
  r.replace(3,'4m')
  r.insert(4,false)
  expect(r.finish(['1m','8p','5s','4m','2s'],2)?.sample.edits).toEqual([
    {index:2,kind:'remove'}, {index:3,kind:'replace',tile:'4m'},
    {index:0,kind:'insert',tile:'1m'}, {index:4,kind:'insert',tile:'2s'},
  ])
})

it('补和牌、指定补入的和牌、移入或放回副露都不产生检测错误', () => {
  const r = review()
  r.remove(0,true)
  r.insert(3,true)
  r.insert(4,true)
  r.insert(5,false)
  r.replace(0,'0s')
  r.replace(0,'5s')
  expect(r.finish(['5s','1z','unknown','8p','6m','5m'],5)).toBeUndefined()
  r.replace(1,'2z')
  expect(r.finish(['5s','2z','unknown','8p','6m','5m'],5)?.sample.edits)
    .toEqual([{index:2,kind:'replace',tile:'2z'}])
})
