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
include_once (dirname(__FILE__)."/kw.php");


$page=@rr('page');
if(!isset($page))
  $page=1;

$page = (int)$page;
$ar = parse_url($scripturl);
$fi_country=@rr('f_country');
$fi_schema=@rr('f_schema');
$fi_ref=@rr('f_ref');
$i_fi_ref=@rr('i_f_ref');
$i_fi_ua=@rr('i_f_ua');
$fi_ip=@rr('f_ip');
$i_fi_ip=@rr('i_f_ip');
$fi_oid=@rr('f_oid');
$fi_se=@rr('f_se');
$fi_qs=@rr('f_qs');
$i_fi_qs=@rr('i_f_qs');
$i_fi_data_from_day=@rr('i_f_data_from_day');
$i_fi_data_from_month=@rr('i_f_data_from_month');
$i_fi_data_from_year=@rr('i_f_data_from_year');
$i_fi_data_to_day=@rr('i_f_data_to_day');
$i_fi_data_to_month=@rr('i_f_data_to_month');
$i_fi_data_to_year=@rr('i_f_data_to_year');

$kvo=$global_settings['stats_num_raws'];
$from=($page-1)*$kvo;
$num=$kvo;

$where="";
$url_add="";
//Формируем запрос для поиска
if($i_fi_data_from_day&&$i_fi_data_from_month&&$i_fi_data_from_year){
  $where.="AND (";
  $where.="`dt`>='$i_fi_data_from_year-$i_fi_data_from_month-$i_fi_data_from_day 00:00:00'";
  $where.=") ";
}

if($i_fi_data_to_day&&$i_fi_data_to_month&&$i_fi_data_to_year){
  $where.="AND (";
  $where.="`dt`<='$i_fi_data_to_year-$i_fi_data_to_month-$i_fi_data_to_day 23:59:59'";
  $where.=") ";
}

if($fi_country&&(!in_array("ALL", $fi_country))){
  $where.="AND (";
  foreach($fi_country as $key=>$ff_country){
    $url_add.="&f_country[]=$ff_country";
    $ff_country=str_replace("None", "", $ff_country);
    if(!$key){
      $where.="`country`='$ff_country' ";
    }else{
      $where.="OR `country`='$ff_country' ";
    }
  }
  
  $where.=") ";
}

if($fi_schema&&(!in_array("ALL", $fi_schema))){
  $where.="AND (";
  foreach($fi_schema as $key=>$ff_schema){
    $url_add.="&f_schema[]=$ff_schema";
    $ff_schema=str_replace("None", "", $ff_schema);
    if(!$key){
      $where.="`sid`='$ff_schema' ";
    }else{
      $where.="OR `sid`='$ff_schema' ";
    }
  }
  
  $where.=") ";
}
if($i_fi_ref){
  $where.="AND (`ref` LIKE '%$i_fi_ref%') ";
  $url_add.="&i_f_ref=$i_fi_ref";
}else{
  if($fi_ref&&(!in_array("ALL", $fi_ref))&&(!in_array("false", $fi_ref))){
    $where.="AND (";
    foreach($fi_ref as $key=>$ff_ref){
      $url_add.="&f_ref[]=$ff_ref";
      $ff_ref=str_replace("None", "", $ff_ref);
      //  $ff_ref = urldecode($ff_ref);
      if(!$key){
        $where.="`ref`='$ff_ref' ";
      }else{
        $where.="OR `ref`='$ff_ref' ";
      }
    }
    
    $where.=") ";
  }
}

if($i_fi_ua){
  $where.="AND (`ua` LIKE '%$i_fi_ua%') ";
}

if($i_fi_ip){
  $where.="AND (`ip` LIKE '%$i_fi_ip%') ";
  $url_add.="&i_f_ip=$i_fi_ip";
}else{
  if($fi_ip&&(!in_array("ALL", $fi_ip))&&(!in_array("false", $fi_ip))){
    $where.="AND (";
    foreach($fi_ip as $key=>$ff_ip){
      $url_add.="&f_ip[]=$ff_ip";
      $ff_ip=str_replace("None", "", $ff_ip);
      //  $ff_ref = urldecode($ff_ref);
      if(!$key){
        $where.="`ip`='$ff_ip' ";
      }else{
        $where.="OR `ip`='$ff_ip' ";
      }
    }
    
    $where.=") ";
  }
}

if($i_fi_qs){
  $where.="AND (`query_string` LIKE '%$i_fi_qs%') ";
  $url_add.="&i_f_qs=$i_fi_qs";
}else{
  if($fi_qs&&(!in_array("ALL", $fi_qs))){
    $where.="AND (";
    foreach($fi_qs as $key=>$ff_qs){
      $url_add.="&f_qs[]=$ff_qs";
      $ff_qs=str_replace("None", "", $ff_qs);
      if(!$key){
        $where.="`query_string`='$ff_qs' ";
      }else{
        $where.="OR `query_string`='$ff_qs' ";
      }
    }
    
    $where.=") ";
  }
}

if($fi_se&&(!in_array("ALL", $fi_se))){
  $where.="AND (";
  foreach($fi_se as $key=>$ff_se){
    $url_add.="&f_se[]=$ff_se";
    $ff_se=str_replace("None", "", $ff_se);
    if(!$key){
      $where.="`se`='$ff_se' ";
    }else{
      $where.="OR `se`='$ff_se' ";
    }
  }
  
  $where.=") ";
}

if($fi_oid&&(!in_array("ALL", $fi_oid))){
  $where.="AND (";
  foreach($fi_oid as $key=>$ff_oid){
    $url_add.="&f_oid[]=$ff_oid";
    $ff_oid=str_replace("None", "", $ff_oid);
    if(!$key){
      $where.="`oid`='$ff_oid' ";
    }else{
      $where.="OR `oid`='$ff_oid' ";
    }
  }
  
  $where.=") ";
}
//***************************


$qu="SELECT * FROM `stats` WHERE 1 $where";
$result=mysql_query($qu);
$total=mysql_num_rows($result);

if($global_settings['stats_show_selects']){
  $qu="SELECT ip FROM `stats` GROUP BY `ip`";
  $result=mysql_query($qu);
  $ip_sel="<select style='width:100%' name='f_ip[]' ><option value='false' SELECTED>--</option><option value='ALL' >ALL</option><option value='None'>None</option>";
  while($line=mysql_fetch_array($result)){
    $ip=$line['ip'];
    if($ip){
      $ip_sel.="<option value='$ip'>$ip</option>";
    }
  }
  $ip_sel.="</select>";
}

if($global_settings['stats_show_selects']){
  $qu="SELECT ref FROM `stats` GROUP BY `ref`";
  $result=mysql_query($qu);
  $ref_sel="<select style='width:100%' name='f_ref[]' ><option value='false' SELECTED>--</option><option value='ALL'>ALL</option><option value='None'>None</option>";
  while($line=mysql_fetch_array($result)){
    $ref=$line['ref'];

    if($ref){
      $ref_sel.="<option value='$ref'>".urldecode($ref)."</option>";
    }
  }
  $ref_sel.="</select>";
}

$qu="SELECT country FROM `stats` GROUP BY `country`";
$result=mysql_query($qu);
$countries_sel="<select style='width:100%' name='f_country[]' size='4' MULTIPLE><option value='ALL' SELECTED>ALL</option><option value='None'>None</option>";
while($line=mysql_fetch_array($result)){
  $cou=$line['country'];
  if($cou){
    $countries_sel.="<option value='$cou'>$cou</option>";
  }
}
$countries_sel.="</select>";

$qu="SELECT sid FROM `stats` GROUP BY `sid`";
$result=mysql_query($qu);
$schema_sel="<select style='width:100%' name='f_schema[]' size='4' MULTIPLE><option value='ALL' SELECTED>ALL</option>";
while($line=mysql_fetch_array($result)){
  $sch=$line['sid'];
  $qu2="SELECT name FROM `schems` WHERE id=$sch";
  $result2=mysql_query($qu2);
  $line2=mysql_fetch_array($result2);
  $sch_name=$line2['name'];
  $schema_sel.="<option value='$sch'>$sch $sch_name</option>";
}
$schema_sel.="</select>";

$qu="SELECT se FROM `stats` GROUP BY `se`";
$result=mysql_query($qu);
$se_sel="<select style='width:100%' name='f_se[]' size='4' MULTIPLE><option value='ALL' SELECTED>ALL</option><option value='None'>None</option>";
while($line=mysql_fetch_array($result)){
  $se=$line['se'];
    $is_se = false;
    if($se)
    {
      foreach ($sengine as $se11)
      {
        if (stristr($se, $se11['host']))
         {
          $is_se = true;
          break;
         }
      }
    }
  if(!empty($se) && $is_se==true)
    $se_sel.="<option value='$se'>$se</option>";
}
$se_sel.="</select>";

if($global_settings['stats_show_selects']){
  $qu="SELECT query_string FROM `stats` GROUP BY `query_string`";
  $result=mysql_query($qu);
  $qs_sel="<select style='width:100%' name='f_qs[]'><option value='ALL' SELECTED>ALL</option><option value='None'>None</option>";
  while($line=mysql_fetch_array($result)){
    $qs=$line['query_string'];
    if($qs)
      $qs_sel.="<option value='$qs'>$qs</option>";
  }
  $qs_sel.="</select>";
}

$qu="SELECT oid FROM `stats` GROUP BY `oid`";
$result=mysql_query($qu);
$oid_sel="<select style='width:100%' name='f_oid[]' size='4' MULTIPLE><option value='ALL' SELECTED>ALL</option>";
while($line=mysql_fetch_array($result)){
  $oid=$line['oid'];
  $qu2="SELECT url FROM `outs` WHERE id=$oid";
  $result2=mysql_query($qu2);
  if(mysql_num_rows($result2)){
    $line2=mysql_fetch_array($result2);
    $out_url=$line2['url'];
    $dots=(strlen($out_url)>50)?"...":"";
    $out_url=substr($out_url, 0, 50).$dots;
    $oid_sel.="<option value='$oid'>$oid $out_url</option>";
  }else{
    $out_url="Deleted";
    if($global_settings['stats_show_del']){
      $oid_sel.="<option value='$oid'>$oid $out_url</option>";
    }
  }
}
$oid_sel.="</select>";

$date_from_sel="<select size=\"1\" height=\"1\" name=\"i_f_data_from_day\">";
$date_from_sel.="<option value=\"0\" SELECTED>--</option>";
for($ii=1;$ii<32;$ii++){
  $jj=sprintf("%02d", $ii);
  $date_from_sel.="<option value=\"$jj\">$jj</option>";
}
$date_from_sel.="</select>";
$date_from_sel.="<select size=\"1\" height=\"1\" name=\"i_f_data_from_month\">";
$date_from_sel.="<option value=\"0\" SELECTED>--</option>";
for($ii=1;$ii<13;$ii++){
  $jj=sprintf("%02d", $ii);
  $date_from_sel.="<option value=\"$jj\">$jj</option>";
}
$date_from_sel.="</select>";
$date_from_sel.="<select size=\"1\" height=\"1\" name=\"i_f_data_from_year\">";
$date_from_sel.="<option value=\"0\" SELECTED>--</option>";
for($ii=2007;$ii<2020;$ii++){
  $jj=sprintf("%04d", $ii);
  $date_from_sel.="<option value=\"$jj\">$jj</option>";
}
$date_from_sel.="</select>";

$date_to_sel="<select size=\"1\" height=\"1\" name=\"i_f_data_to_day\">";
$date_to_sel.="<option value=\"0\" SELECTED>--</option>";
for($ii=1;$ii<32;$ii++){
  $jj=sprintf("%02d", $ii);
  $date_to_sel.="<option value=\"$jj\">$jj</option>";
}
$date_to_sel.="</select>";
$date_to_sel.="<select size=\"1\" height=\"1\" name=\"i_f_data_to_month\">";
$date_to_sel.="<option value=\"0\" SELECTED>--</option>";
for($ii=1;$ii<13;$ii++){
  $jj=sprintf("%02d", $ii);
  $date_to_sel.="<option value=\"$jj\">$jj</option>";
}
$date_to_sel.="</select>";
$date_to_sel.="<select size=\"1\" height=\"1\" name=\"i_f_data_to_year\">";
$date_to_sel.="<option value=\"0\" SELECTED>--</option>";
for($ii=2007;$ii<2020;$ii++){
  $jj=sprintf("%04d", $ii);
  $date_to_sel.="<option value=\"$jj\">$jj</option>";
}
$date_to_sel.="</select>";

$ref_inp="<input style='width:100%' type='text' name='i_f_ref' />";

$ua_inp="<input style='width:100%' type='text' name='i_f_ua' />";

$ip_inp="<input style='width:100%' type='text' name='i_f_ip' />";

$qs_inp="<input style='width:100%' type='text' name='i_f_qs' />";

if($where == "")
{
 $where = "AND `out_url` NOT LIKE '%".$ar['host']."/go%'";
}
 $qu="SELECT * FROM `stats` WHERE 1 $where ORDER BY `dt` DESC LIMIT $from,$num";

$result=mysql_query($qu);

if(isset($fi_schema[0]))
{
 if($fi_schema[0] >= 0)
  {
    $quS="SELECT * FROM `schems` WHERE `id`={$fi_schema[0]}";
    $resultS=mysql_query($quS); //Читаем данные о схеме


    while($rres=mysql_fetch_array($resultS)){
      $schema_name=$rres['name'];
      break;
    }

    if(isset($schema_name)) echo "See schema <font color=red><b>$schema_name</b></font> [Id: <font color=red><b>{$fi_schema[0]}</b></font>]";
  }
}

echo "<br/><br/><table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30'>";
echo "Filters";
echo "</td><tr><td>";
$style1="style='width:15%'";
$style2="style='width:50%'";
$style3="";
echo "<form style='font-size:10px' method='GET' enctype='application/x-www-form-urlencoded' name='filters_form' id='filters_form' title='Filters'>
 <table style='width:100%'>
  <tr>
  <td style='width:15%'>
  <div>
  Дата:
  </div>
  <div>
  С:
  </div>
  <div>
  $date_from_sel
  </div>
  <div>
  По:
  </div>
  <div>
  $date_to_sel
  </div>
  </td>
  <td>
  <table style='width:100%'>
  <tr>
   <td>
   Страна:
   </td>
   <td>
   Схема:
   </td>
   <td>
   Аут:
   </td>
   <td>
   SE:
   </td>
    </tr>
  <tr>
   <td>
   $countries_sel
   </td>
   <td>
   $schema_sel
   </td>
   <td>
   $oid_sel
   </td>
   <td>
   $se_sel
   </td>
  </tr>
  </table>
  </td>
  </tr>
 </table>
     <table style='width:100%'>
   <tr>
   <td $style1>
   Реферер:
   </td>";
if($global_settings['stats_show_selects']){
  echo "<td $style2>
   $ref_sel
   </td>
   <td>
   или
   </td>";
}
echo "<td $style3>
   $ref_inp
   </td>
   </tr>
   </table>

   <table style='width:100%'>
   <tr>
   <td $style1>
   User-Agent:
   </td>";
echo "<td $style3>
   $ua_inp
   </td>
   </tr>
   </table>

   <table style='width:100%'>
   <tr>
   <td $style1>
   IP:
   </td>";
if($global_settings['stats_show_selects']){
  echo "<td $style2>
   $ip_sel
   </td>
   <td>
   или
   </td>";
}
echo "<td $style3>
   $ip_inp
   </td>
   </tr>
   </table>

   <table style='width:100%'>
   <tr>
   <td $style1>
   Поисковый запрос
   </td>";
if($global_settings['stats_show_selects']){
  echo "<td $style2>
   $qs_sel
   </td>
   <td>
   или
   </td>";
}
echo "<td $style3>
   $qs_inp
   </td>
   </tr>
   </table>
   <input type='submit' value='Вперед' />
</form>
";
echo "</td></tr></table>";
echo "<table border='1' cellpadding='4' width='100%'>";
echo "<tr background='img/bg_table.jpg' style='font-weight:bold;'><td height='30'>";
echo "TDS Traffic Stats (Showing $kvo records per page. Total $total records.)";
echo "</td></table>";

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
if($global_settings['stats_show_ua']){
  echo "User Agent";
  echo "</td><td>";
}
echo "REFERER";
echo "</td><td>";
echo "OUT";
echo "</td><td>";
echo "SCHEMA";
echo "</td><td>";
echo "SE";
echo "</td><td>";
echo "QUERY";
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
  echo "</td><td>";
  $country=$line['country'];
  if(!$country)
    $country="None";
  echo $country;
  echo "<a style='$stat_style' href='stats.php?f_country[]=$country'>S</a>";
  echo "</td><td>";
  $ip=$line['ip'];
  echo "<a href='http://whois.domaintools.com/$ip' target='_blank'>$ip</a>";
  echo "<a style='$stat_style' href='stats.php?f_ip[]=$ip'>S</a>";
  echo "</td><td>";
  if($global_settings['stats_show_ua']){
    $ua=FormSecure($line['ua']);
    echo "<span style='font-size:9px;'>".$ua."</span>";
    echo "</td><td>";
  }
  $ref=urldecode($line['ref']);
  $ref=($ref)?$ref:"None";
  $ref=FormSecure($line['ref']);
  $dots=(strlen($ref)>60)?"...":"";
  $ref_conc=substr($ref, 0, 60).$dots;
  if($ref=="None"){
    echo $ref_conc;
  }else{
    echo "<a href='$ref' target='_blank'>$ref_conc</a>";
  }
  echo "<a style='$stat_style' href='stats.php?f_ref[]=$ref'>S</a>";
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
  $url=FormSecure($url);
  echo "<a href='".$url."' target='_blank'>$descr</a>";
  
  echo " <a style='$stat_style' href='stats.php?f_oid[]=$oid'>S</a>";
  echo "</td><td>";
  $sid=$line['sid'];
  echo $sid;
  echo "<a style='$stat_style' href='stats.php?f_schema[]=$sid'>S</a>";
  echo "</td><td>";
  $refref=urldecode($line['refref']);
  $refref=FormSecure($line['refref']);
  $se_url=$line['se'];
  if($refref){
    if($se_url){
      echo "<a href='$refref' target='_blank'>$se_url</a>";
    }else{
      echo "<a href='$refref' target='_blank'>Unknown/Not SE</a>";
    }
  }else{
    echo "Unknown/Not SE";
  }
  echo "</td><td>";
  $se_query=$line['query_string'];
  echo "$se_query";
  echo "</td></tr>";
  $fl=!$fl;
  $sch++;
}
echo "</table><table><tr><td>";
echo "Pages ";
$nnum=0;
$ppage=1;
while($nnum<=$total){
  if($page==$ppage)
    $col="#FF0000";
  else
    $col="#400000";
  echo "<a style='font-weight:bold; color:$col' href='stats.php?page=$ppage".$url_add."'>$ppage</a>  ";
  $nnum=$nnum+$kvo;
  $ppage++;
}
echo "</td></tr></table><br/>";
?>
<!--Content end-->
</td>
</tr>
</table>
<br />
</td>
</tr>
</table>