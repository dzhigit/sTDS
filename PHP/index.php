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

if(isset($_GET['ppp'])){
  if(FormSecure($_GET['ppp'])=="out"){
    $loginok=false;
    setcookie('pwd', "", time()-3600);
    session_destroy();
    header("Location: enter.php");
    exit;
  }
}

include_once (dirname(__FILE__)."/login.php");
include_once (dirname(__FILE__)."/header.php");

$action=@rr('action');
$name=@rr('name');
$sid=@rr('sid');

if($action=='add'){ //Добавление схемы
  $qu="INSERT INTO schems VALUES (NULL, '$name')";
  $result=mysql_query($qu);
}

if($action=='reset'){
  echo "No available!!!<br>";
}

if($action=='delete'){
  $qu="DELETE FROM `schems` WHERE `id`=$sid";
  $result=mysql_query($qu); //Удаляем схему
  

  $qu="DELETE FROM `outs` WHERE `id` IN (SELECT `oid` FROM `tds_out2s` WHERE `sid`=$sid)";
  $result=mysql_query($qu); //Удаляем все ауты удаляемой схемы
  

  $qu="DELETE FROM `filters` WHERE `id` IN (SELECT `fid` FROM `filt2o` WHERE `oid` IN (SELECT `oid` FROM `out2s` WHERE `sid`=$sid))";
  $result=mysql_query($qu); //Удаляем все фильтры всех аутов удаляемой схемы
  

  $qu="DELETE FROM `outs_stat` WHERE `oid` IN (SELECT `oid` FROM `out2s` WHERE `sid`=$sid)";
  $result=mysql_query($qu); //Удаляем всю статистику аутов удаляемой схемы
  

  $qu="DELETE FROM `filt2o` WHERE `oid` IN (SELECT `oid` FROM `out2s` WHERE `sid`=$sid)";
  $result=mysql_query($qu); //Удаляем все связи фильтров и аутов удаляемой схемы
  

  $qu="DELETE FROM `out2s` WHERE `sid`=$sid";
  $result=mysql_query($qu); //Удаляем все связи аутов и удаляемой схемы
}

$shad="#EAEAEA";
$light="#FFFFFF";
$fl=true;
echo "<table border='0' cellpadding='1' cellspacing='0' width='100%'>";
echo "<tr><td width='35%' valign=top>";

echo "<table border='1' cellpadding='5' width='400'>";
echo "<tr background='img/bg_table.jpg'><td>";
echo "<strong>ID</strong>";
echo "</td><td width='100'>";
echo "<strong>Schema Info (U/H)</strong>";
echo "</td><td>";
echo "<strong>Send Traffic URL</strong>";
echo "</td><td>";
echo "<strong>Opt.</strong>";
echo "</td></tr>";
$sch=0;
$stat_style=" border:1px solid #84D878;
        text-decoration:none;
        padding:1px;
        color:#84D878;
        font-size:10px;
        ";

$qu="SELECT * FROM `schems` ORDER BY `id`";
/*
Вытаскиваем уники и хиты схемы:
*/
$result=mysql_query($qu);
while($schema=mysql_fetch_array($result)){
  $sid = $schema['id'];
  $qu1="SELECT SUM(o.`hits`) hits, SUM(o.`unics`) unics 
       FROM `schems` s,
            `outs_stat` o
      WHERE o.`oid` IN (SELECT `oid` FROM `out2s` o2  WHERE `sid` = {$sid})
   GROUP BY s.`id` ORDER BY s.`id` ASC;";
  $result1=mysql_query($qu1);
  $schemai=mysql_fetch_array($result1);

  $qub="SELECT count(*) count FROM `outs` WHERE `id` IN (SELECT `oid` FROM `out2s` WHERE `sid`=$sid) AND `upbot_disabled` = '1'";
  $resultb=mysql_query($qub); //Читаем все ауты для данной схемы...
  $lineb=mysql_fetch_array($resultb);
  $ubt = "";
  if($lineb['count'] > 0)
  {
   $ubt = "<br><font color=red><b>OFF OUT by UpTime Bot</b></font>";
  }

  if($fl)
    $col=$shad;
  else
    $col=$light;
  echo "<tr style='background:$col'><td id='c$sch'>";
  echo $ssid=$schema['id'];
  echo "</td><td>Name: <b><font color=blue>";
  echo $sname=$schema['name'].$ubt;
  $z = md5($schema['name']);
  echo "</font></b><br/><a href='#' onClick=\"window.open('{$scripturl}renames.php?ssid=$ssid&z=$z','RSchema','width=300,height=160,toolbar=no,menubar=no,status=no,resizable=no')\">[Rename]</a>"." <b style='font-size:7pt'>U:" . number_format($schemai['unics'], 0, '', '\'') . "/R:" . number_format($schemai['hits'], 0, '', '\'')."</b>";
  echo "</td><td>";
  echo "<a target='_blank' href='$scripturl"."{$redic_script}?sid=".$ssid."'>$scripturl"."{$redic_script}?sid=".$ssid."</a>";
  echo "</td><td>";
  echo "<div onclick='rems(".$ssid.",\"".$sname."\")' style='background:#FEDC9A; padding:1px; cursor:pointer; font-size:10px;border:1px solid #AFAFAF'>DEL</div>
  <a style='background:#DEF9C0; padding:1px; cursor:pointer; font-size:10px;border:1px solid #AFAFAF; display:block' href='stats.php?f_schema[]=$ssid'>&nbsp;<strong>S</strong>&nbsp;</a>
  <div onclick='showout(".$ssid.")' style='background:#DBF7F9; padding:1px; cursor:pointer; font-size:10px;border:1px solid #AFAFAF'>OUTS&rarr;</div>
  <form style='display:none' name='ddd$ssid' action='' method='post'>
  <input name='action' type='hidden' value='delete'>
  <input name='sid' type='hidden' value='$ssid'>
  </form>";
  echo "</td></tr>";
  $fl=!$fl;
  $sch++;
}
echo "</table>";
?>
<br />
<form style="margin: 2px;" name="aaa" action="" method="post"><input
  name="action" type="hidden" value="add"> <input id="iii" name="name"
  type="text" value=""> <input type="submit" value="Add New Schema"></form>
All Countries
<a href="#" onclick="showc();return true;">Show</a>
|
<a href="#" onclick="hidec();return true;">Hide</a>
</td>
<!-- </tr>
<tr> -->
<td valign=top>
<!-- <br> -->
<div id='outs'></div>
<div id='filters'></div>
</td>
</tr>
</table>
<script language=javascript>

 function rems (sid,sname) {
  var is_del = confirm("Are you sure to delete schema '"+sname+"' with id="+sid+"?");
  if (is_del) {
    document.forms['ddd' + sid].submit();
  }
 }
 function showc () {
  var ccc = document.getElementById("country");
  ccc.innerHTML = "<iframe style='border:1px solid #B2B2B2' width='83%' height='380' src='allc.php'></iframe>";
 }
 function hidec () {
  var ccc = document.getElementById("country");
  ccc.innerHTML = "";
 }
 function showout (id) {
  var ccc = document.getElementById("outs");
  ccc.innerHTML = "<iframe style='border:1px solid #B2B2B2' width='100%' height='600' src='editout.php?sid="+id+"'></iframe>";
  var ccc2 = document.getElementById("filters");
  ccc2.innerHTML = "";
 }
</script>
<table width='100%'>
  <tr>
    <td width='40%' valign=top>
    <div id='country'></div>
    </td>
    <td valign=top>
    <div id='filters_2'></div>
    </td>

  </tr>
</table>


<br />
<br />
<br />
<!--Content end-->
</td>
</tr>
<tr>
  <td class="copy" height="30" bgcolor="#585B61">Original Script author: mizhgan. MOD author: JackSoft</td>
</tr>
</table>

<br />
</td>
</tr>
</table>