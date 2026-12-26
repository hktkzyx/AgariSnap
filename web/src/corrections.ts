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
  private changes = new Map<number, Edit>()

  constructor(private reply: Reply, private image: Blob, private consent: string) {
    this.sources = reply.tiles.map((_,index) => index)
  }
  replace(pos: number, tile: Tile) {
    const index = this.sources[pos]
    if (typeof index !== 'number') return
    // Classify the user's choice against the original reading before the editor clears its flag.
    const reading = this.reply.tiles[index]
    if (tile !== reading.candidates[0].tile) this.changes.set(index,{kind:'replace',index,tile})
    else if (reading.flags.length) this.changes.set(index,{kind:'confirm',index,tile})
    else this.changes.delete(index)
  }
  insert(pos: number, manual: boolean) {
    this.sources.splice(pos,0,manual ? undefined : 'added')
  }
  remove(pos: number, toMeld: boolean) {
    const [index] = this.sources.splice(pos,1)
    // Moving a tile detaches its rack position, but keeps any review of the original box.
    if (typeof index === 'number' && !toMeld) this.changes.set(index,{kind:'remove',index})
  }
  finish(tiles: Face[], win: number | null): Feedback | undefined {
    if (tiles.length !== this.sources.length) return
    const edits = [...this.changes.values()].sort((a,b) => a.index-b.index)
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
