/* Seyzar's scrabble engine — pure logic, testable in node. */
(function (root) {
  const LETTER_VALUES = { a:1,b:3,c:3,d:2,e:1,f:4,g:2,h:4,i:1,j:8,k:5,l:1,m:3,n:1,o:1,p:3,q:10,r:1,s:1,t:1,u:1,v:4,w:4,x:8,y:4,z:10 };
  const DISTRIBUTION = { a:9,b:2,c:2,d:4,e:12,f:2,g:3,h:2,i:9,j:1,k:1,l:4,m:2,n:6,o:8,p:2,q:1,r:6,s:4,t:6,u:4,v:2,w:2,x:1,y:2,z:1,'?':2 };

  // premium board: 'TW','DW','TL','DL', center is DW
  function buildPremiums() {
    const P = Array.from({length:15},()=>Array(15).fill(''));
    const set=(r,c,v)=>{P[r][c]=v;};
    [[0,0],[0,7],[0,14],[7,0],[7,14],[14,0],[14,7],[14,14]].forEach(([r,c])=>set(r,c,'TW'));
    [[1,1],[2,2],[3,3],[4,4],[10,10],[11,11],[12,12],[13,13],[1,13],[2,12],[3,11],[4,10],[10,4],[11,3],[12,2],[13,1]].forEach(([r,c])=>set(r,c,'DW'));
    set(7,7,'DW'); // center star
    [[1,5],[1,9],[5,1],[5,5],[5,9],[5,13],[9,1],[9,5],[9,9],[9,13],[13,5],[13,9]].forEach(([r,c])=>set(r,c,'TL'));
    [[0,3],[0,11],[2,6],[2,8],[3,0],[3,7],[3,14],[6,2],[6,6],[6,8],[6,12],[7,3],[7,11],[8,2],[8,6],[8,8],[8,12],[11,0],[11,7],[11,14],[12,6],[12,8],[14,3],[14,11]].forEach(([r,c])=>set(r,c,'DL'));
    return P;
  }
  const PREMIUM = buildPremiums();

  function shuffle(a){ for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));const t=a[i];a[i]=a[j];a[j]=t;} return a; }

  function newBag(){
    const bag=[];
    for(const L in DISTRIBUTION){ for(let i=0;i<DISTRIBUTION[L];i++) bag.push(L); }
    return shuffle(bag);
  }

  function draw(bag, n){
    const out=[];
    for(let i=0;i<n && bag.length;i++) out.push(bag.pop());
    return out;
  }

  function emptyBoard(){ return Array.from({length:15},()=>Array(15).fill(null)); }

  function newGame(){
    const bag=newBag();
    const g={
      board: emptyBoard(),
      bag,
      racks:[draw(bag,7), draw(bag,7)],
      scores:[0,0],
      turn:0,
      firstMove:true,
      over:false,
      played:[[],[]] // words each played
    };
    return g;
  }

  function cell(g,r,c){ return g.board[r][c]; }

  // Return the maximal contiguous run through (r,c) along dir 'H' or 'V'.
  function runThrough(board, r, c, dir){
    const dr = dir==='V'?1:0, dc = dir==='H'?1:0;
    let sr=r, sc=c;
    while(true){
      const pr=sr-dr, pc=sc-dc;
      if(pr<0||pc<0||pr>14||pc>14||!board[pr][pc]) break;
      sr=pr; sc=pc;
    }
    const cells=[];
    let rr=sr, cc=sc;
    while(rr>=0&&cc>=0&&rr<15&&cc<15&&board[rr][cc]){
      cells.push([rr,cc]); rr+=dr; cc+=dc;
    }
    return cells;
  }

  function wordOf(board, cells){ return cells.map(([r,c])=>board[r][c].letter).join(''); }

  // placements: [{r,c,letter,isBlank}] ; returns {ok, error} or {ok, boardAfter, score, words, rackAfter}
  function tryPlay(g, placements, dict){
    if(g.over) return {ok:false, error:'The game is over.'};
    if(!placements || !placements.length) return {ok:false, error:'Place at least one tile.'};

    // bounds, duplicates, occupancy
    const seen=new Set();
    for(const p of placements){
      if(p.r<0||p.c<0||p.r>14||p.c>14) return {ok:false, error:'Off the board.'};
      const k=p.r+','+p.c;
      if(seen.has(k)) return {ok:false, error:'Two tiles on one square.'};
      seen.add(k);
      if(g.board[p.r][p.c]) return {ok:false, error:'That square is taken.'};
      if(!p.letter || !/^[a-z]$/.test(p.letter)) return {ok:false, error:'Bad letter on a tile.'};
    }

    // one line
    const rows=new Set(placements.map(p=>p.r));
    const cols=new Set(placements.map(p=>p.c));
    if(rows.size>1 && cols.size>1) return {ok:false, error:'Tiles must be in one row or one column.'};

    // first move must cover the center
    if(g.firstMove){
      if(!seen.has('7,7')) return {ok:false, error:'The first word must cover the center star.'};
    }

    // temp board
    const boardAfter = g.board.map(row=>row.slice());
    for(const p of placements) boardAfter[p.r][p.c] = {letter:p.letter, isBlank:!!p.isBlank, fresh:true};

    // connectivity (non-first): at least one placed tile adjacent to a pre-existing tile
    if(!g.firstMove){
      let touches=false;
      for(const p of placements){
        for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const nr=p.r+dr, nc=p.c+dc;
          if(nr>=0&&nc>=0&&nr<15&&nc<15&&g.board[nr][nc]) touches=true;
        }
      }
      if(!touches) return {ok:false, error:'Your word must connect to a tile already on the board.'};
    }

    // collect runs through each placed tile; validate
    const runKeys=new Set();
    const words=[];
    const runs=[];
    for(const p of placements){
      for(const dir of ['H','V']){
        const cells=runThrough(boardAfter,p.r,p.c,dir);
        if(cells.length<2) continue;
        const key=cells[0][0]+','+cells[0][1]+'-'+cells[cells.length-1][0]+','+cells[cells.length-1][1];
        if(runKeys.has(key)) continue;
        runKeys.add(key);
        const w=wordOf(boardAfter,cells);
        if(!dict.has(w)) return {ok:false, error:'"'+w.toUpperCase()+'" is not in the word list.'};
        runs.push(cells);
        words.push(w);
      }
    }
    if(!runs.length) return {ok:false, error:'That is a single tile with no word.'};

    // ensure every placed tile is part of at least one word run
    const covered=new Set();
    for(const cells of runs) for(const [r,c] of cells) covered.add(r+','+c);
    for(const p of placements){
      if(!covered.has(p.r+','+p.c)) return {ok:false, error:'Every tile must be part of a word.'};
    }

    // scoring — premiums apply only to tiles placed THIS turn
    const freshKeys=new Set(placements.map(p=>p.r+','+p.c));
    let total=0;
    for(const cells of runs){
      let sum=0, wordMult=1;
      for(const [r,c] of cells){
        const t=boardAfter[r][c];
        let lv=t.isBlank?0:(LETTER_VALUES[t.letter]||0);
        if(freshKeys.has(r+','+c)){
          const prem=PREMIUM[r][c];
          if(prem==='DL') lv*=2;
          else if(prem==='TL') lv*=3;
          else if(prem==='DW') wordMult*=2;
          else if(prem==='TW') wordMult*=3;
        }
        sum+=lv;
      }
      total+=sum*wordMult;
    }

    // commit
    const next={ ...g, board:boardAfter };
    next.scores=g.scores.slice();
    next.scores[g.turn]+=total;
    next.firstMove=false;
    next.played=g.played.map(x=>x.slice());
    next.played[g.turn]=g.played[g.turn].concat(words);

    // refill current rack using used tiles
    const rackAfter = g.racks[g.turn].slice();
    // remove one of each used letter (or blank) from rack
    const used = placements.map(p=>({letter:p.letter, isBlank:!!p.isBlank}));
    for(const u of used){
      let idx=-1;
      for(let i=0;i<rackAfter.length;i++){
        const t=rackAfter[i];
        if(u.isBlank){ if(t==='?'){idx=i;break;} }
        else if(t===u.letter){ idx=i;break; }
      }
      if(idx>=0) rackAfter.splice(idx,1);
    }
    const redraw=draw(next.bag, 7-rackAfter.length);
    const fullRack=rackAfter.concat(redraw);
    next.racks=g.racks.slice();
    next.racks[g.turn]=fullRack;

    // switch turn
    next.turn=1-g.turn;

    // game over: bag empty and a rack empty
    if(next.bag.length===0 && (next.racks[0].length===0 || next.racks[1].length===0)) next.over=true;

    return {ok:true, game:next, score:total, words};
  }

  function pass(g){
    const next={...g, turn:1-g.turn};
    return next;
  }

  const API={LETTER_VALUES, DISTRIBUTION, PREMIUM, newGame, tryPlay, pass, shuffle, emptyBoard};
  if(typeof module!=='undefined' && module.exports) module.exports=API;
  root.SeyScrabble=API;
})(typeof window!=='undefined'?window:globalThis);
