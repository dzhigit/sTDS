<?php
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

if($is_ip_access == '1')
{
  $is_denied = true;
  $ip=getip(); //IP-адрес серфера
  $ccc = sizeof($ip_access);
  for($i=0; $i<$ccc; $i++)
  {
   if(eregi("^{$ip_access[$i]}", $ip))
   {
    $is_denied = false;
    break;
   }
  }
 if($is_denied == true)
 {
    header('HTTP/1.1 403 Forbidden');
    die("<h1>403 Forbidden</h1>");
 }
}

include_once (dirname(__FILE__)."/login.php");
include_once (dirname(__FILE__)."/header.php");

if(isset($_GET['data'])){
  $tmp=explode("-", gg('data'));
  $today=date('Y-m-d', mktime(0, 0, 0, $tmp[1], $tmp[2]-1, $tmp[0]));
  $today2=date('Y-m-d', mktime(0, 0, 0, $tmp[1], $tmp[2], $tmp[0]));
  $today3=date('Y-m-d', mktime(0, 0, 0, $tmp[1], $tmp[2]+1, $tmp[0]));
  print "<center><a href='?data=$today'>< $today</a> | $today2 | <a href='?data=$today3'>$today3 ></a>";
}else{
  die("Не указана дата");
}

print "<table width=100%><tr><td valign=left align=top><font color=#CC6600>";

// данные для первого графика
$grl[]=0;
$data_img="tl0=0&";
$tav=0;
for($i=1;$i<25;$i++){
  if($i==1){
    print "<b>$today:</b>";
  }
  $qu=' SELECT COUNT(DISTINCT ip)'.' AS count FROM `stats`'.' WHERE dt > "'.$today.' '.($i-1).':00:00" AND dt <= "'.$today.' '.($i-1).':59:59"';
  
  $result=mysql_query($qu);
  $line=mysql_fetch_array($result);
  
  $grl[]=$line['count'];
  $data_img.="tl$i=$grl[$i]&";
  print "<br>".($i-1)." - ".$grl[count($grl)-1]." ";
  $tav+=$grl[count($grl)-1];
}
$avg1=ceil($tav/24);
print "<br><hr>";
print "<b>AVG: ".$avg1."</b>";
print "<br><hr>";
print "<b>Fact: ".$tav."</b>";
print "<br><hr><br>";

print "</td><td><font color=#0000FF>";

// данные для второго графика
$gr[]=0;
$data_img.="t0=0&";
$eav=0;
$lt=0;
for($i=1;$i<25;$i++){
  if($i==1){
    print "<b>$today2:</b>";
  }
  $qu=' SELECT COUNT(DISTINCT ip)'.' AS count FROM `stats`'.' WHERE dt > "'.$today2.' '.($i-1).':00:00" AND dt <= "'.$today2.' '.($i-1).':59:59"';
  
  $result=mysql_query($qu);
  $line=mysql_fetch_array($result);
  
  $gr[]=$line['count'];
  $data_img.="t$i=$gr[$i]&";
  print "<br>".($i-1)." - ".$gr[count($gr)-1]." ";
  if($gr[count($gr)-1]>0)
    $lt=$i;
  $eav+=$gr[count($gr)-1];
}
$avg2=ceil($eav/$lt);
print "<br><hr>";
print "<b>AVG: ".$avg2."</b>";
print "<br><hr>";
print "<b>Fact: ".$eav."</b>";
print "<br><hr>";
print "<b>Future: ".($avg2*24)."</b>";
print "</td><td valign=center align=center><img src='stats_img2.php?$data_img'></td></tr></table><p align=right> Разработка графической статистики <a href='http://everydayonline.ru/'>Каждый день on-line</a></p>";
?>

<!--Content end-->
</td>
</tr>
<tr>
  <td class="copy" height="30" bgcolor="#585B61">Script author: mizhgan</td>
</tr>
</table>

<br />
</td>
</tr>
</table>