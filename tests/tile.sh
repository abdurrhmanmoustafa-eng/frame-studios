# tile.sh out a b c d : four pictures into one sheet
cd .dev/shots; o=$1; shift; ffmpeg -v error -y -i $1.png -i $2.png -i $3.png -i $4.png -filter_complex "[0]scale=1240:-1[a];[1]scale=1240:-1[b];[2]scale=1240:-1[c];[3]scale=1240:-1[d];[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack" $o.png
