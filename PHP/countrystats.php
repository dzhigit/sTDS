<?php

error_reporting(E_ERROR);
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

echo "<table border='1' cellpadding='4' width='100%'>";
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='10'>";
echo "TDS Traffic Stats by Country (Top 20)";
echo "</td><tr><td>";
echo "</td></tr></table>";

$stat_style=" border:1px solid #84D878;
        text-decoration:none;
        margin:2px;
        padding:2px;
        color:#84D878;
        font-size:9px;
        ";
echo "<table border='1' cellpadding='4' width='100%'>";
$chart = new PieChart(800,480);
$chartL = new VerticalBarChart(800,480);

$dataSet = new XYDataSet();
$dataSetL = new XYDataSet();

$qu="SELECT count(`country`) as ccount FROM `stats`";
$result=mysql_query($qu);
$line=mysql_fetch_array($result);
$allc = $line['ccount'];
$qu="SELECT `country`, count(`country`) as ccount, count(DISTINCT `ip`) as ipu FROM `stats` group by `country` order by ccount desc LIMIT 0,20";
$qu="SELECT `country`,  count(DISTINCT `ip`) as ccount FROM `stats` group by `country` order by ccount desc LIMIT 0,20  ";
$result=mysql_query($qu);
while($line=mysql_fetch_array($result)){
   $out_country=$line['country'];
     $out_count=$line['ccount'];
  $prc = intval($out_count/$allc*10000)/100;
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
<td align=center>
<img alt="Pie chart"  src="tmp/country.png" style="border: 0px solid gray;"/>
<img alt="Bar chart"  src="tmp/countryL.png" style="border: 0px solid gray;"/>
</td>
</table>
