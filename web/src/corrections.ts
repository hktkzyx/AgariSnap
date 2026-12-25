import type { Reply } from './recognition'
import type { Face, Tile } from './tiles'

type Edit = { kind:'replace'|'confirm'|'insert'; index:number; tile:Tile }
  | { kind:'remove'; index:number }
export interface Feedback {
  consent: string
  originChecked?: boolean
  image: Blob
  sample: Reply & { schema_version:1; edits:Edit[] }
}

// The rack changes order as the user edits it. The original detection IDs never move.
export class Corrections {
  private sources: (number | 'added' | undefined)[]
  private changes = new Map<number, Tile | null>()

  constructor(private reply: Reply, private image: Blob, private consent: string) {
    this.sources = reply.tiles.map((_,index) => index)
  }
  replace(pos: number, tile: Tile) {
    const id = this.sources[pos]
    if (typeof id === 'number') this.changes.set(id,tile)
  }
  insert(pos: number, manual: boolean) {
    this.sources.splice(pos,0,manual ? undefined : 'added')
  }
  remove(pos: number, toMeld: boolean) {
    const [id] = this.sources.splice(pos,1)
    if (typeof id !== 'number') return
    // A meld can be edited and put back in a different order. Drop that association.
    if (toMeld) this.changes.delete(id)
    else this.changes.set(id,null)
  }
  finish(tiles: Face[], win: number | null): Feedback | undefined {
    if (tiles.length !== this.sources.length) return
    const edits: Edit[] = []
    this.reply.tiles.forEach((reading,index) => {
      const tile = this.changes.get(index)
      if (tile === undefined) return
      if (tile === null) edits.push({kind:'remove',index})
      else if (tile !== reading.candidates[0].tile) edits.push({kind:'replace',index,tile})
      else if (reading.flags.length) edits.push({kind:'confirm',index,tile})
    })
    this.sources.forEach((source,i) => {
      const tile = tiles[i]
      if (source !== 'added' || i === win || tile === 'unknown') return
      // Keep only a hint for later boxing, never guess the missing tile's coordinates.
      const next = this.sources.slice(i+1).find(id => typeof id === 'number')
      edits.push({kind:'insert',index:next ?? this.reply.tiles.length,tile})
    })
    if (!edits.length) return
    const { request_id, model_version, tiles: original } = this.reply
    return {
      consent:this.consent, image:this.image,
      originChecked:this.reply.originChecked,
      sample:{ schema_version:1, request_id, model_version, tiles:original, edits },
    }
  }
}
