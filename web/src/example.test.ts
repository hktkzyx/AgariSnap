import { describe, expect, it } from 'vitest'
import { scoreExample } from './example'

describe('东一局，南家门清荣和西家', () => {
  it('二万是两面，可计平和', () => {
    expect(scoreExample(2)).toMatchObject({
      yaku: ['平和', '断幺九'], han: 2, fu: 30, points: 2000,
      payments: [0, 2000, -2000, 0],
    })
  })

  it('同一副成牌改和三万，嵌张无平和', () => {
    expect(scoreExample(3)).toMatchObject({
      yaku: ['断幺九'], han: 1, fu: 40, points: 1300,
      payments: [0, 1300, -1300, 0],
    })
  })
})
