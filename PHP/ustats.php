<?php

error_reporting(E_ERROR);
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");
include_once (dirname(__FILE__)."/libchart/classes/libchart.php");


echo '
<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">
<html>
<head>
<title>TDS</title>
<link rel="STYLESHEET" type="text/css" href="img/style.css">
</head>
<body>
';

$fi_oid=@rr('f_oid');

if(!isset($fi_oid)){
  echo "<h1>FORBIDDEN!</h1>";
  exit();
}

if(!isset($_GET['h'])){
  echo "<h1>FORBIDDEN!</h1>";
  exit();
}

$u_stat_hash=gg('h');

$fi_oid[0]=(int)$fi_oid[0];

$qu="SELECT * FROM `outs` WHERE `id`=".$fi_oid[0];
$result2=mysql_query($qu);
$line2=mysql_fetch_array($result2);

if(!isset($line2['ustat'])||$line2['ustat']!=$u_stat_hash){
  echo "<h1>FORBIDDEN!</h1>";
  exit();
}

$outsid = $line2['id'];

$qu="SELECT * FROM `outs_stat` WHERE `oid`=".$fi_oid[0];
$result2=mysql_query($qu);
$line2=mysql_fetch_array($result2);
if(isset($line2['sale']))
  $out_sale=$line2['sale'];
else
  $out_sale=0; // JackSoft

if(isset($line2['hits']))
  $out_hits=$line2['hits'];
else
  $out_hits=0;

if(isset($line2['unics']))
  $out_unics=$line2['unics'];
else
  $out_unics=0;

$qu="SELECT * FROM `schems` WHERE `id`=(SELECT sid FROM `out2s` WHERE `oid`={$outsid})";
$result=mysql_query($qu); //Читаем данные о схеме

while($rres=mysql_fetch_array($result)){
  $schema_name=$rres['name'];
}

echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30'>";
echo "[<font color=\"blue\">{$schema_name}</font>] Unics: <font color=red>".$out_unics."</font> Hits: <font color=red>".$out_hits."</font> [<font color=green>Sale Need: <font color=blue>$out_sale</font> Unics</font>]";
echo "</td><tr><td>";
echo "</td></tr></table>";

$qu="SELECT dt, country, ip, ua, oid, out_url FROM `stats` WHERE `oid`='".$fi_oid[0]."' group by ip ORDER BY `dt` DESC LIMIT 0,50";
$result=mysql_query($qu);

echo "<table border='1' cellpadding='4' width='100%'>";
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30'>";
echo "TDS Traffic Stats (Last 50 Unics)";
echo "</td><tr><td>";
echo "</td></tr></table>";

$sch=0;
$shad="#E0E0E0";
$light="#FFFFFF";
$stat_style=" border:1px solid #84D878;
        text-decoration:none;
        margin:2px;
        padding:2px;
        color:#84D878;
        font-size:9px;
        ";
$fl=true;
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30'>";
echo "Date";
echo "</td><td>";
echo "Country";
echo "</td><td>";
echo "IP";
echo "</td><td>";
echo "User Agent";
echo "</td><td>";
echo "OUT";
echo "</td></tr>";
$sch=0;
$ii=0;
while($line=mysql_fetch_array($result)){
  if($fl)
    $col=$shad;
  else
    $col=$light;
  echo "<tr style='background:$col'><td id='c$sch'>";
  $mydate = strtotime($line['dt']);
  $x = mktime(date("G", $mydate)+$global_settings['time_offset'], date("i", $mydate), date("s", $mydate),  date("m", $mydate), date("d", $mydate), date("Y", $mydate));
  $dt = strftime("%d.%m.%Y %H:%M:%S", $x);
  echo $dt;
  echo "</td><td align=center>";
  $country=$line['country'];
  if(!$country)
    $country="None";
  echo $country;
  echo "</td><td>";
  $ip=$line['ip'];
  echo "<a href='http://whois.domaintools.com/$ip' target='_blank'>$ip</a>";
  echo "</td><td>";
  $ua=FormSecure($line['ua']);
  echo "<span style='font-size:9px;'>".$ua."</span>";
  echo "</td><td>";
  $oid=$line['oid'];
  $descr=$oid;
  $out_url=$line['out_url'];
  $qu2="SELECT url FROM `outs` WHERE id=$oid";
  $result2=mysql_query($qu2);
  if(mysql_num_rows($result2)){
    $line2=mysql_fetch_array($result2);
    $url=$line2['url'];
    if($out_url)
      $url=$out_url;
  }else{
    $descr="$oid Del";
    $url=$out_url;
  }
  echo "<a href='".$url."' target='_blank'>$url</a>";
  
  echo "</td></tr>";
  $fl=!$fl;
  $sch++;
}
echo "</table><br/>";
?>
<!--Content end-->
</td>
</tr>
</table>
<br />
</td>
</tr>
</table>
<?php
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='10'>";
echo "TDS Traffic Stats by Country (Top 20)";
echo "</td><tr><td>";
echo "</td></tr></table>";

$sch=0;
$shad="#E0E0E0";
$light="#FFFFFF";
$stat_style=" border:1px solid #84D878;
        text-decoration:none;
        margin:2px;
        padding:2px;
        color:#84D878;
        font-size:9px;
        ";
$fl=true;

echo "<table border='1' cellpadding='4' width='100%'>";
$chart = new PieChart(800,480);
$chartL = new VerticalBarChart(800,480);

$dataSet = new XYDataSet();
$dataSetL = new XYDataSet();

$qu="SELECT count(`country`) as ccount FROM `stats`";
$result=mysql_query($qu);
$line=mysql_fetch_array($result);
$allc = $line['ccount'];

$qu="SELECT `country`,  count(DISTINCT `ip`) as ccount FROM `stats` WHERE `oid`=".$fi_oid[0]." group by `country` order by `ccount` desc LIMIT 0,20";
$result=mysql_query($qu);
while($line=mysql_fetch_array($result)){
   $out_country=$line['country'];
   $out_count=$line['ccount'];
   $prc = intval($out_count/$allc)*100;
   $dataSet->addPoint(new Point($out_country." ($out_count)", $out_count));
   $dataSetL->addPoint(new Point($out_country." ($out_count)", $out_count));
}
$chart->setDataSet($dataSet);
$chartL->setDataSet($dataSetL);

$chart->setTitle("Stats by Country");
$chart->render("tmp/country.png");
$chartL->setTitle("Stats by Country");
$chartL->render("tmp/countryL.png");
echo "</table><br/>";
?>
<!--Content end-->
<table align=center>
<tr><td align=center>
<img alt="Pie chart" src="tmp/country.png" style="border: 0px solid gray;"/>
</td></tr>
<tr><td align=center>
<img alt="Bar chart" src="tmp/countryL.png" style="border: 0px solid gray;"/>
</td></tr>
</table>
