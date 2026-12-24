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

error_reporting(E_ERROR);

$sid=@rr('f_oid');
$ssid=@rr('sid');
$action=@rr('action');
$nvalue=@rr('new_value');
$h=@rr('h');

$sid=(int)$sid;
$ssid=(int)$ssid;

if(empty($action) || $action!="save")
{
 $qu="SELECT ustat FROM outs o where o.id=$sid";
 $result=mysql_query($qu);
 $line=mysql_fetch_array($result);
 $ustat=$line['ustat'];
 if($ustat != $h)
 {
  echo "<h1>Forbidden!</h1>";
  exit;
 }

 $qu="SELECT s.id sid, s.name sname from schems s order by s.id";
 $result=mysql_query($qu);
?>

<h1>OUT ID: <?= $sid ?></h1>
<form action="to_schema.php" method="POST">
<input type="hidden" name="action" value="save">
<input type="hidden" name="f_oid" value="<?= $sid ?>">
<input type="hidden" name="sid" value="<?= $ssid ?>">
<b>Select <b>NEW</b> Schema Name:</b><br/>
<select name='new_value'>

<?php
while($line=mysql_fetch_array($result)){
 $value = $line['sid'];
 $desc = "<b>[id:$value]</b> ".$line['sname'];
 echo"<option value='{$value}'>{$desc}</option>\n";
}
?>

</select><br/>
<input type="submit" value="Save">
</form>
<?php
}

if($action == "save")
{
 $qu="UPDATE `out2s` SET `sid` = '$nvalue' WHERE `oid`=$sid";
 $result=mysql_query($qu);
?>
<script language="JavaScript">
  window.opener.location.href="<?= $scripturl ?>editout.php?sid=<?= $ssid ?>";
  self.close();
</script>
<?php
}
?>