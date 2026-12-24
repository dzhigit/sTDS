<?php

error_reporting(0);
include_once (dirname(__FILE__)."/config.php");
include_once (dirname(__FILE__)."/functions.php");

if($is_ip_access == '1')
{
  $is_denied = true;
  $ip=getip(); //IP- ¤аҐб бҐадҐа 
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



echo '
<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.0 Transitional//EN">
<html>
<head>
<meta http-equiv="content-type" content="text/html; charset=Windows-1251">
<title>TDS</title>
<link rel="STYLESHEET" type="text/css" href="img/style.css">
</head>
<body>
';

$page=@rr('page');
if(!isset($page))
  $page=1;

$u_stat_hash=gg('h');

$qu="SELECT max(dt) AS dt FROM `keys`";
$result=mysql_query($qu); //...и их статы...
$line=mysql_fetch_array($result);
$dt_m=$line['dt'];
$qu="INSERT INTO `keys` (dt, keyword) SELECT dt, query_string AS keyword FROM `stats` WHERE `dt` > '$dt_m' AND query_string <> ''";
$result=mysql_query($qu); //...и их статы...

$qu="SELECT count(keyword) as count FROM `keys`";
$result=mysql_query($qu); //...и их статы...
$line=mysql_fetch_array($result);
$kcount = $line['count'];

$qu="SELECT keyword qs, count(keyword) as count FROM `keys` WHERE keyword <> '' group by keyword order by count desc LIMIT 0,100";
$result=mysql_query($qu); //...и их статы...
//$line = mysql_fetch_array($result);


$where="";
$url_add="";

echo "<b>TOP 100 Popular Keywords (All keywords in base: $kcount)</b>";
echo "<hr>Export ALL Keys into: | <a href='keystats_csv.php'>CSV</a> | <a href='keystats_txt.php'>TXT</a> | <a href='delkeys.php'><<= Delete All Keys =>></a> |<hr>";
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30' align=center>";
echo "Keyword";
echo "</td><td align=center>";
echo "Count";
echo "</td>";
$sch=0;
$ii=0;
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

$fl = true;
while($line=mysql_fetch_array($result)){
  if($fl)
    $col=$shad;
  else
    $col=$light;
  $fl = !$fl;
  echo "<tr style='background:$col'><td id='c$sch'>";
  echo trim($line['qs']);
  echo "</td><td align=center>";
  echo $line['count'];
  echo "</td></tr>";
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