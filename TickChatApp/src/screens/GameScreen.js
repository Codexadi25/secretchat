import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { C, styles } from '../theme';
import { Button, SectionHeader } from '../components/UI';

export default function GameScreen() {
  const [board, setBoard] = useState(Array(9).fill(''));
  const [turn, setTurn] = useState('X');
  const [score, setScore] = useState({ X: 0, O: 0, draws: 0 });
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const winner = wins.map(l => l.every(i => board[i] && board[i] === board[l[0]]) ? board[l[0]] : null).find(Boolean);
  const draw = !winner && board.every(Boolean);
  const play = i => { if (board[i] || winner || draw) return; const next = [...board]; next[i] = turn; setBoard(next); setTurn(turn === 'X' ? 'O' : 'X'); };
  const reset = () => { if (winner) setScore(s => ({ ...s, [winner]: s[winner] + 1 })); else if (draw) setScore(s => ({ ...s, draws: s.draws + 1 })); setBoard(Array(9).fill('')); setTurn('X'); };
  return <ScrollView contentContainerStyle={styles.scrollContent}><View style={styles.gameCard}>
    <SectionHeader eyebrow="MINI GAME" title="Three in a row."/>
    <View style={styles.scoreRow}><Text style={styles.muted}>X <Text style={styles.scoreNum}>{score.X}</Text></Text><Text style={styles.muted}>Draws <Text style={styles.scoreNum}>{score.draws}</Text></Text><Text style={styles.muted}>O <Text style={styles.scoreNum}>{score.O}</Text></Text></View>
    <Text style={styles.gameStatus}>{winner ? `${winner} wins!` : draw ? "It's a draw." : `Player ${turn}'s turn`}</Text>
    <View style={styles.board}>{board.map((v, i) => <Pressable key={i} onPress={() => play(i)} style={styles.cell}><Text style={[styles.cellText, v === 'X' && { color: C.purple }, v === 'O' && { color: C.green }]}>{v}</Text></Pressable>)}</View>
    <Button title={winner || draw ? 'Next round' : 'Restart game'} onPress={reset}/>
  </View></ScrollView>;
}
