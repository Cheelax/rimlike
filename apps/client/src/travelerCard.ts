/** Illustration locale. Ni capture de la fenêtre, ni lecture de la session. */
export function downloadLeaf(page: string): void {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 800;
  const g = canvas.getContext("2d");
  if (!g) return;
  const ink = "#332d21";
  const red = "#9c3824";
  const paper = g.createLinearGradient(0, 0, 1200, 800);
  paper.addColorStop(0, "#fff8e4");
  paper.addColorStop(1, "#ebd9b2");
  g.fillStyle = paper;
  g.fillRect(0, 0, 1200, 800);
  g.strokeStyle = "#866c46";
  for (const margin of [25, 32]) g.strokeRect(margin, margin, 1200 - margin * 2, 800 - margin * 2);

  const [title, ...story] = page.split("\n");
  const [episode, biome] = title.split(" · ");
  g.fillStyle = red;
  g.font = "bold 24px Georgia, serif";
  g.fillText("RIMLIKE    /    CARNET DE COLONIE", 100, 110);
  g.textAlign = "right";
  g.fillText(biome.toUpperCase(), 1095, 110);
  g.textAlign = "left";
  g.fillStyle = ink;
  g.font = "bold 76px Georgia, serif";
  g.fillText(episode, 96, 220);
  g.font = "36px Georgia, serif";
  let y = 310;
  for (const paragraph of story) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? line + " " + word : word;
      if (g.measureText(next).width > 975) {
        g.fillText(line, 100, y);
        y += 50;
        line = word;
      } else line = next;
    }
    g.fillText(line, 100, y);
    y += 72;
  }

  // Au bas de la page, deux lignes de crête et le foulard noué au bâton.
  g.fillStyle = "#cfb780";
  g.fill(new Path2D("M33 709 Q150 590 354 681 T770 678 Q935 600 1167 674 V767 H33Z"));
  g.fillStyle = "#636846";
  g.fill(new Path2D("M33 676 Q205 730 425 704 T841 696 Q1050 666 1167 719 V767 H33Z"));
  g.fillStyle = "#ecdbac";
  g.fill(new Path2D("M360 767 Q620 736 506 713 Q472 700 658 692 Q512 703 538 710 Q674 735 530 767Z"));
  g.fillStyle = ink;
  g.fill(new Path2D("M903 735 L929 529 L936 528 L914 736Z"));
  g.fillStyle = red;
  g.fill(new Path2D("M926 544 C979 514 1000 570 1091 534 L1062 570 L1093 596 C1029 625 992 567 922 602Z"));
  g.fill(new Path2D("M932 548 Q894 551 879 599 L924 571Z"));

  const link = document.createElement("a");
  link.download = "rimlike-le-foulard-rouge.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}
