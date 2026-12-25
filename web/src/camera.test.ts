import { describe, expect, it } from 'vitest'
import { viewfinderRect } from './camera'

describe('横向取景', () => {
  it('保留 16∶9 原帧，竖向及 4∶3 视频居中取景，不拉伸或旋转牌面', () => {
    expect(viewfinderRect(2560,1440)).toEqual({x:0,y:0,w:2560,h:1440})
    expect(viewfinderRect(1280,960)).toEqual({x:0,y:120,w:1280,h:720})
    expect(viewfinderRect(720,1280)).toEqual({x:0,y:437.5,w:720,h:405})
    expect(viewfinderRect(2400,1080)).toEqual({x:240,y:0,w:1920,h:1080})
  })
})
